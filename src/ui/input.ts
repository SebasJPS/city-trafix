import { type Camera, toWorld } from '../render/camera';
import { centerOf, type Point, rightOf } from '../render/pose';
import { DX, DY, dirBetween, laneOf, laneTo, type Network, nodeAt, reverse } from '../sim/network';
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

/** So weit reicht eine Kreuzung in die Strasse hinein, wenn der Finger auf der Strasse liegt. */
const JUNCTION_OVER_STREET = 0.7;

/**
 * Wie hitTest, aber mit Spielraum in Feldern: es zählt das nächste Strassenfeld. So lassen
 * sich kleine Felder mit dem Finger treffen, ohne dass Kreuzungen kurze Strassen verdecken.
 */
export function hitNear(net: Network, wx: number, wy: number, reach: number): Hit {
  const exact = hitTest(net, wx, wy);
  if (exact.kind === 'junction' || reach <= 0) return exact;
  const max = exact.kind === 'street' ? Math.min(reach, JUNCTION_OVER_STREET) : reach;
  let near: { node: NodeId; dist: number } | null = null;
  for (const node of tilesWithin(wx, wy, max)) {
    if (!net.isStreet(node) || (exact.kind === 'street' && !net.isJunction(node))) continue;
    const c = centerOf(node);
    const dist = Math.hypot(c.x - wx, c.y - wy);
    if (dist <= max && (!near || dist < near.dist)) near = { node, dist };
  }
  if (!near) return exact;
  if (net.isJunction(near.node)) return { kind: 'junction', node: near.node };
  return { kind: 'street', lane: laneOf(near.node, net.streetArms(near.node)[0]!) };
}

function tilesWithin(wx: number, wy: number, reach: number): NodeId[] {
  const tiles: NodeId[] = [];
  for (let y = Math.floor(wy - reach); y <= wy + reach; y++) {
    for (let x = Math.floor(wx - reach); x <= wx + reach; x++) {
      if (nodeAt(x, y) >= 0) tiles.push(nodeAt(x, y));
    }
  }
  return tiles;
}

/** Nächstes Strassenstück in Reichweite, das `accept` erfüllt. */
export function nearestEdge(
  net: Network,
  wx: number,
  wy: number,
  reach: number,
  accept: (a: NodeId, b: NodeId) => boolean,
): LaneId | null {
  let best: { lane: LaneId; dist: number } | null = null;
  for (const a of tilesWithin(wx, wy, reach + 1)) {
    for (const d of net.streetArms(a)) {
      const lane = laneOf(a, d);
      if ((d !== 1 && d !== 2) || !accept(a, laneTo(lane))) continue;
      const c = centerOf(a);
      const along = Math.min(1, Math.max(0, (wx - c.x) * DX[d] + (wy - c.y) * DY[d]));
      const dist = Math.hypot(wx - c.x - DX[d] * along, wy - c.y - DY[d] * along);
      if (dist <= reach && (!best || dist < best.dist)) best = { lane, dist };
    }
  }
  return best?.lane ?? null;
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
  /** Tippen im Strassenmodus, `reach` ist der Spielraum in Feldern */
  tapRoad(world: Point, reach: number): void;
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
    const reach = e.pointerType === 'mouse' ? 0 : TOUCH_REACH;
    if (on.roadMode()) on.tapRoad(world(p), Math.max(STREET_HIT, reach / on.camera().scale));
    else on.tap(hitAt(p, reach), p);
  });

  canvas.addEventListener('pointercancel', () => (active = null));
  canvas.addEventListener('pointerleave', () => {
    if (!active) on.hover({ kind: 'none' });
  });
}
