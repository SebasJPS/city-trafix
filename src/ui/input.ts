import { type Camera, toWorld } from '../render/camera';
import type { Point } from '../render/pose';
import { rightOf } from '../render/pose';
import { DX, DY, dirBetween, laneOf, type Network, nodeAt, reverse } from '../sim/network';
import type { Dir, LaneId, NodeId } from '../sim/types';

export type Hit =
  | { kind: 'junction'; node: NodeId }
  | { kind: 'street'; lane: LaneId }
  | { kind: 'none' };

const JUNCTION_HIT = 0.5;
const STREET_HIT = 0.4;
/** Weniger Bewegung in Pixeln zählt als Tippen. */
const TAP_SLOP = 8;
/** Spielraum für Finger in Pixeln. */
const TOUCH_REACH = 18;

export const tileAt = (p: Point): NodeId => nodeAt(Math.floor(p.x), Math.floor(p.y));

/** Was liegt unter dem Punkt? Auf Strassen bestimmt die rechte Fahrspur die Richtung. */
export function hitTest(net: Network, wx: number, wy: number): Hit {
  const n = tileAt({ x: wx, y: wy });
  if (n < 0 || !net.isStreet(n)) return { kind: 'none' };
  const dx = wx - Math.floor(wx) - 0.5;
  const dy = wy - Math.floor(wy) - 0.5;
  if (net.isJunction(n) && Math.hypot(dx, dy) <= JUNCTION_HIT) return { kind: 'junction', node: n };

  let best: { arm: Dir; dist: number } | null = null;
  for (const arm of net.streetArms(n)) {
    const along = Math.min(0.5, Math.max(0, dx * DX[arm] + dy * DY[arm]));
    const dist = Math.hypot(dx - DX[arm] * along, dy - DY[arm] * along);
    if (!best || dist < best.dist) best = { arm, dist };
  }
  if (!best || best.dist > STREET_HIT) return { kind: 'none' };
  const r = rightOf(best.arm);
  const lane = laneOf(n, best.arm);
  return { kind: 'street', lane: dx * r.x + dy * r.y >= 0 ? lane : reverse(lane) };
}

/**
 * Wie hitTest, aber mit Spielraum in Feldern: zuerst die nächste Kreuzung, dann die
 * nächste Strasse. So lassen sich kleine Felder auch mit dem Finger treffen.
 */
export function hitNear(net: Network, wx: number, wy: number, reach: number): Hit {
  const exact = hitTest(net, wx, wy);
  if (exact.kind === 'junction' || reach <= 0) return exact;
  const around: { node: NodeId; dist: number }[] = [];
  for (let y = Math.floor(wy - reach); y <= wy + reach; y++) {
    for (let x = Math.floor(wx - reach); x <= wx + reach; x++) {
      const node = nodeAt(x, y);
      const dist = Math.hypot(x + 0.5 - wx, y + 0.5 - wy);
      if (node >= 0 && dist <= reach && net.isStreet(node)) around.push({ node, dist });
    }
  }
  around.sort((a, b) => a.dist - b.dist);
  const junction = around.find((a) => net.isJunction(a.node));
  if (junction) return { kind: 'junction', node: junction.node };
  const near = around[0];
  if (exact.kind === 'street' || !near) return exact;
  return { kind: 'street', lane: laneOf(near.node, net.streetArms(near.node)[0]!) };
}

/** Felder, die eine Bewegung neu betritt, auch wenn der Zeiger mehrere überspringt. */
export function tilesAlong(from: Point, to: Point): NodeId[] {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.2);
  const tiles: NodeId[] = [];
  let last = tileAt(from);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const n = tileAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    if (n !== last && n >= 0) tiles.push(n);
    last = n;
  }
  return tiles;
}

export interface InputHandlers {
  camera(): Camera;
  net(): Network;
  roadMode(): boolean;
  /** Tippen oder Klicken ausserhalb des Strassenmodus */
  tap(hit: Hit, at: Point): void;
  /** Mauszeiger ohne gedrückte Taste */
  hover(hit: Hit): void;
  /** Tippen im Strassenmodus */
  tapRoad(world: Point): void;
  /** Ziehen von Feld zu Feld. true, wenn es ab b weitergehen kann. */
  dragRoad(a: NodeId, b: NodeId): boolean;
}

/** Verbindet Maus, Stift und Finger mit den Spielbefehlen. */
export function attachInput(canvas: HTMLCanvasElement, on: InputHandlers): void {
  let active: { id: number; start: Point; last: Point; moved: boolean; tile: NodeId } | null = null;

  const local = (e: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const world = (p: Point) => toWorld(on.camera(), p.x, p.y);
  const hitAt = (p: Point, reach = 0) => {
    const w = world(p);
    return hitNear(on.net(), w.x, w.y, reach / on.camera().scale);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (active || e.button !== 0) return;
    const p = local(e);
    active = { id: e.pointerId, start: p, last: p, moved: false, tile: tileAt(world(p)) };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!active) {
      if (e.pointerType === 'mouse') on.hover(hitAt(p));
      return;
    }
    if (e.pointerId !== active.id) return;
    if (Math.hypot(p.x - active.start.x, p.y - active.start.y) > TAP_SLOP) active.moved = true;
    if (active.moved && on.roadMode()) {
      for (const n of tilesAlong(world(active.last), world(p))) {
        if (dirBetween(active.tile, n) !== null && on.dragRoad(active.tile, n)) active.tile = n;
      }
    }
    active.last = p;
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!active || e.pointerId !== active.id) return;
    const { moved } = active;
    active = null;
    if (moved) return;
    const p = local(e);
    if (on.roadMode()) on.tapRoad(world(p));
    else on.tap(hitAt(p, e.pointerType === 'mouse' ? 0 : TOUCH_REACH), p);
  });

  canvas.addEventListener('pointercancel', () => (active = null));
  canvas.addEventListener('pointerleave', () => {
    if (!active) on.hover({ kind: 'none' });
  });
}
