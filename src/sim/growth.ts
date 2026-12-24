import {
  DEST_SPACING,
  GRID_H,
  GRID_W,
  HOUSE_DEST_SPACING,
  JUNCTION_SPACING,
  MAX_STREET_RUN,
  MIN_NEW_STREET,
  START_RING,
  STREET_ATTEMPTS,
  WIDE_SHARE,
} from './config';
import { DIRS, laneBetween, laneOf, neighbor, Network, nodeAt, nodeX, nodeY, opposite } from './network';
import type { Rng } from './rng';
import { canReach } from './routing';
import type { Color, Dir, NodeId } from './types';

export interface Building {
  node: NodeId;
  color: Color;
  kind: 'house' | 'dest';
  /** Strassenfeld, an dem die Zufahrt liegt */
  street: NodeId;
}

/** Rechteck in Feldern, Ränder einschliesslich. */
export interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

type CanTouch = (n: NodeId) => boolean;

const ALL_NODES: readonly NodeId[] = Array.from({ length: GRID_W * GRID_H }, (_, n) => n);

const contains = (a: Area, n: NodeId) =>
  nodeX(n) >= a.x0 && nodeX(n) <= a.x1 && nodeY(n) >= a.y0 && nodeY(n) <= a.y1;

const distance = (a: NodeId, b: NodeId) =>
  Math.abs(nodeX(a) - nodeX(b)) + Math.abs(nodeY(a) - nodeY(b));

export function createStartCity(rng: Rng): { net: Network; buildings: Building[] } {
  const net = new Network();
  const { x0, y0, x1, y1 } = START_RING;
  for (let x = x0; x < x1; x++) {
    net.addStreet(nodeAt(x, y0), nodeAt(x + 1, y0));
    net.addStreet(nodeAt(x, y1), nodeAt(x + 1, y1));
  }
  for (let y = y0; y < y1; y++) {
    net.addStreet(nodeAt(x0, y), nodeAt(x0, y + 1));
    net.addStreet(nodeAt(x1, y), nodeAt(x1, y + 1));
  }
  for (const n of ALL_NODES) for (const d of net.streetArms(n)) net.setWide(laneOf(n, d), true);
  const around: Area = { x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 };
  const buildings: Building[] = [];
  for (const kind of ['dest', 'house', 'house'] as const) {
    const b = growBuilding(net, buildings, rng, around, kind, 'red', () => true);
    if (!b) throw new Error('Startstadt hat keinen Platz');
    buildings.push(b);
  }
  return { net, buildings };
}

/**
 * Baut eine Strasse von einer bestehenden Strasse zu einer anderen, also immer eine
 * Schlaufe oder Querverbindung und nie eine Sackgasse. false, wenn kein Platz ist.
 */
export function growStreet(net: Network, rng: Rng, area: Area, canTouch: CanTouch): boolean {
  const junctions = ALL_NODES.filter((n) => net.isJunction(n));
  const canAttach = (n: NodeId) =>
    canTouch(n) &&
    net.drivewayArms(n).length === 0 &&
    junctions.every((j) => j === n || distance(j, n) >= JUNCTION_SPACING);
  const starts = ALL_NODES.filter((n) => net.isStreet(n) && contains(area, n) && canAttach(n));
  if (starts.length === 0) return false;

  for (let i = 0; i < STREET_ATTEMPTS; i++) {
    const start = rng.pick(starts);
    const out = rng.pick(DIRS);
    const depth = rng.int(3, 5);
    const side = ((out + rng.pick([1, 3])) % 4) as Dir;
    const width = rng.pick([0, 3, 4, 5, 6, 7]);
    const path = tracePath(net, area, start, out, depth, side, width);
    if (!path) continue;
    const end = path[path.length - 1]!;
    if (!canAttach(end) || distance(start, end) < JUNCTION_SPACING) continue;
    if (!keepsClear(net, path)) continue;
    const joinsWide = [start, end].some((n) => DIRS.some((d) => net.isWide(laneOf(n, d))));
    const wide = joinsWide && rng.next() < WIDE_SHARE;
    const build = (on: Network) => {
      for (let k = 1; k < path.length; k++) {
        on.addStreet(path[k - 1]!, path[k]!);
        if (wide) on.setWide(laneBetween(path[k - 1]!, path[k]!), true);
      }
    };
    const trial = net.clone();
    build(trial);
    if (trial.isCramped()) continue;
    build(net);
    return true;
  }
  return false;
}

/** Felder von start nach aussen, seitwärts und zurück bis zur nächsten Strasse, sonst null. */
function tracePath(
  net: Network,
  area: Area,
  start: NodeId,
  out: Dir,
  depth: number,
  side: Dir,
  width: number,
): NodeId[] | null {
  const legs: [Dir, number][] =
    width === 0
      ? [[out, MAX_STREET_RUN]]
      : [
          [out, depth],
          [side, width],
          [opposite(out), depth + 3],
        ];
  const path = [start];
  let n = start;
  for (const [dir, steps] of legs) {
    for (let s = 0; s < steps; s++) {
      n = neighbor(n, dir);
      if (n < 0 || !contains(area, n) || net.isBuilding(n)) return null;
      path.push(n);
      if (net.isStreet(n)) return path.length >= MIN_NEW_STREET + 2 ? path : null;
    }
  }
  return null;
}

/** Neue Strassenfelder berühren bestehende Strassen nur an den beiden Enden. */
function keepsClear(net: Network, path: readonly NodeId[]): boolean {
  const start = path[0]!;
  const end = path[path.length - 1]!;
  return path.slice(1, -1).every((n, i, inner) =>
    DIRS.map((d) => neighbor(n, d)).every(
      (m) =>
        m < 0 ||
        !net.isStreet(m) ||
        (m === start && i === 0) ||
        (m === end && i === inner.length - 1),
    ),
  );
}

const hasSpace = (net: Network, street: NodeId) =>
  !net.isJunction(street) && net.drivewayArms(street).length === 0;

/** Stellt ein Gebäude an eine Strasse und gibt es zurück, null ohne passenden Platz. */
export function growBuilding(
  net: Network,
  buildings: readonly Building[],
  rng: Rng,
  area: Area,
  kind: Building['kind'],
  color: Color,
  canTouch: CanTouch,
): Building | null {
  const kin = buildings.filter((b) => b.color === color);
  const keepsDistance = (n: NodeId) =>
    kin.every((b) => {
      if (b.kind !== 'dest' && kind !== 'dest') return true;
      return distance(b.node, n) >= (b.kind === kind ? DEST_SPACING : HOUSE_DEST_SPACING);
    });
  const spots: Building[] = [];
  for (const street of ALL_NODES) {
    if (!net.isStreet(street) || net.streetArms(street).length > 2) continue;
    if (!canTouch(street)) continue;
    const besides = DIRS.map((d) => neighbor(street, d));
    // Abstand zu Kreuzungen und anderen Zufahrten lässt Platz für Stau und neue Strassen.
    if (besides.some((n) => n >= 0 && net.isStreet(n) && !hasSpace(net, n))) continue;
    for (const node of besides) {
      if (node < 0 || !contains(area, node) || net.isStreet(node) || net.isBuilding(node)) continue;
      if (keepsDistance(node)) spots.push({ node, color, kind, street });
    }
  }
  while (spots.length > 0) {
    const [spot] = spots.splice(rng.int(0, spots.length - 1), 1);
    const trial = net.clone();
    trial.addDriveway(spot!.node, spot!.street);
    // Das erste Gebäude der Stadt steht dafür, dass auch neue Farben am Netz hängen.
    const linked = [...kin.filter((b) => b.kind !== kind), ...buildings.slice(0, 1)].every(
      (b) => canReach(trial, b.node, spot!.node) && canReach(trial, spot!.node, b.node),
    );
    if (!linked || trial.isCramped()) continue;
    net.addDriveway(spot!.node, spot!.street);
    return spot!;
  }
  return null;
}
