/** y * GRID_W + x */
export type NodeId = number;
/** 0 = N, 1 = O, 2 = S, 3 = W */
export type Dir = 0 | 1 | 2 | 3;
/** Gerichtete Spur: from * 4 + dir */
export type LaneId = number;
export type Color = 'red' | 'blue' | 'yellow' | 'green' | 'purple';

/** Fahrt über eine Kreuzung: Arm der Einfahrt und Arm der Ausfahrt. */
export interface Movement {
  from: Dir;
  to: Dir;
}

export type SelectableControl =
  | { kind: 'rightOfWay'; stops: Dir[] }
  | { kind: 'priority'; main: [Dir, Dir] }
  /** Phase 0 gilt für N/S, Phase 1 für O/W. `since` ist der Startzeitpunkt. */
  | { kind: 'signal'; green: [number, number]; since: number }
  | { kind: 'roundabout' };

/** `driveway` gilt automatisch an Zufahrten und ist nicht wählbar. */
export type Control = SelectableControl | { kind: 'driveway'; minor: Dir[] };
