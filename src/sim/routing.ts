import { GRID_H, GRID_W } from './config';
import { DIRS, laneDir, laneOf, laneTo, type Network, opposite } from './network';
import type { LaneId, NodeId } from './types';

const LANES = GRID_W * GRID_H * 4;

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
  const open: LaneId[] = [start];
  cost[start] = 0;
  const before = (a: LaneId, b: LaneId) => cost[a]! < cost[b]! || (cost[a] === cost[b] && a < b);

  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (before(open[i]!, open[best]!)) best = i;
    const l = open[best]!;
    open[best] = open[open.length - 1]!;
    open.pop();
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
