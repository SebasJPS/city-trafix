import { GRID_H, GRID_W } from './config';
import { DIRS, laneDir, laneFrom, laneOf, laneTo, type Network, opposite, reverse } from './network';
import type { LaneId, NodeId } from './types';

const LANES = GRID_W * GRID_H * 4;

/** Warteschlange nach Kosten, bei Gleichstand nach Spurnummer. */
class LaneHeap {
  private readonly items: LaneId[] = [];

  constructor(private readonly cost: Float64Array) {}

  get size(): number {
    return this.items.length;
  }

  private before(a: LaneId, b: LaneId): boolean {
    const [ca, cb] = [this.cost[a]!, this.cost[b]!];
    return ca < cb || (ca === cb && a < b);
  }

  /** Auch nötig, wenn die Kosten einer Spur gesunken sind. */
  push(l: LaneId): void {
    const { items } = this;
    let i = items.push(l) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(l, items[parent]!)) break;
      items[i] = items[parent]!;
      i = parent;
    }
    items[i] = l;
  }

  pop(): LaneId {
    const { items } = this;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length === 0) return top;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= items.length) break;
      if (child + 1 < items.length && this.before(items[child + 1]!, items[child]!)) child++;
      if (!this.before(items[child]!, last)) break;
      items[i] = items[child]!;
      i = child;
    }
    items[i] = last;
    return top;
  }
}

/**
 * Dijkstra über Spuren, damit Wenden ausgeschlossen ist. Enthält start.
 * Bei gleichen Kosten gewinnt die kleinere Spurnummer.
 */
export function findRoute(
  net: Network,
  start: LaneId,
  goal: NodeId,
  extraCost?: (l: LaneId) => number,
): LaneId[] | null {
  const cost = new Float64Array(LANES).fill(Infinity);
  const prev = new Int32Array(LANES).fill(-1);
  const done = new Uint8Array(LANES);
  const open = new LaneHeap(cost);
  cost[start] = 0;
  open.push(start);

  while (open.size > 0) {
    const l = open.pop();
    if (done[l]) continue;
    done[l] = 1;

    const n = laneTo(l);
    if (n === goal) {
      const route = [l];
      for (let p = prev[l]!; p !== -1; p = prev[p]!) route.unshift(p);
      return route;
    }
    for (const d of DIRS) {
      if (d === opposite(laneDir(l))) continue;
      const next = laneOf(n, d);
      if (!net.hasLane(next) || done[next]) continue;
      // Wer schon in einem gesperrten Abschnitt steckt, darf ihn fertig fahren.
      if (!net.isOpen(next) && (net.isOpen(l) || net.isJunction(n))) continue;
      const c = cost[l]! + 1 + (extraCost ? extraCost(next) : 0);
      if (c < cost[next]!) {
        cost[next] = c;
        prev[next] = l;
        open.push(next);
      }
    }
  }
  return null;
}

/** Kosten von jedem Gebäude, das das Ziel erreicht, wie bei `findRoute` ab seiner Ausfahrt. */
export function distancesTo(
  net: Network,
  goal: NodeId,
  extraCost: (l: LaneId) => number,
): Map<NodeId, number> {
  const cost = new Float64Array(LANES).fill(Infinity);
  const done = new Uint8Array(LANES);
  const open = new LaneHeap(cost);
  const found = new Map<NodeId, number>();
  const start = reverse(driveOut(net, goal));
  cost[start] = 0;
  open.push(start);
  while (open.size > 0) {
    const l = open.pop();
    if (done[l]) continue;
    done[l] = 1;
    const n = laneFrom(l);
    if (net.isBuilding(n)) {
      found.set(n, cost[l]!);
      continue;
    }
    const c = cost[l]! + 1 + extraCost(l);
    for (const d of DIRS) {
      const before = reverse(laneOf(n, d));
      if (d === laneDir(l) || !net.hasLane(laneOf(n, d)) || !net.isOpen(before)) continue;
      if (c < cost[before]!) {
        cost[before] = c;
        open.push(before);
      }
    }
  }
  return found;
}

/** Einzige Spur aus einem Gebäude auf die Strasse. */
export function driveOut(net: Network, building: NodeId): LaneId {
  const arm = net.drivewayArms(building)[0];
  if (arm === undefined) throw new Error(`Gebäude ${building} hat keine Zufahrt`);
  return laneOf(building, arm);
}

export function canReach(net: Network, fromBuilding: NodeId, toBuilding: NodeId): boolean {
  return findRoute(net, driveOut(net, fromBuilding), toBuilding) !== null;
}

/** Alle Gebäude, die von einem Gebäude aus erreichbar sind. */
export function reachableBuildings(net: Network, from: NodeId): Set<NodeId> {
  const seen = new Uint8Array(LANES);
  const found = new Set<NodeId>();
  const queue = [driveOut(net, from)];
  seen[queue[0]!] = 1;
  for (const l of queue) {
    const n = laneTo(l);
    if (net.isBuilding(n)) {
      found.add(n);
      continue;
    }
    for (const d of DIRS) {
      const next = laneOf(n, d);
      if (d === opposite(laneDir(l)) || seen[next] || !net.hasLane(next) || !net.isOpen(next)) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return found;
}
