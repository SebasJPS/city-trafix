/** y * GRID_W + x */
export type NodeId = number;
/** 0 = N, 1 = O, 2 = S, 3 = W */
export type Dir = 0 | 1 | 2 | 3;
/** Gerichtete Spur: from * 4 + dir */
export type LaneId = number;
export type Color = 'red' | 'blue' | 'yellow' | 'green' | 'purple';

/** Fahrspur innerhalb einer Richtung: 0 = rechts, 1 = links, nur auf breiten Strassen. */
export type Track = 0 | 1;

/** Fahrt über eine Kreuzung: Arm und Spur der Einfahrt und der Ausfahrt, ohne Angabe rechts. */
export interface Movement {
  from: Dir;
  to: Dir;
  fromTrack?: Track;
  toTrack?: Track;
  /** Enge Rechtskurve um eine breite Ecke, dort ist nur Platz für ein Auto. */
  tight?: boolean;
  /** Fährt von oder auf eine Hauptstrasse. */
  wide?: boolean;
}

export type SelectableControl =
  | { kind: 'rightOfWay'; stops: Dir[] }
  | { kind: 'priority'; main: [Dir, Dir] }
  /** Phase 0 gilt für N/S, Phase 1 für O/W. `since` ist der Startzeitpunkt. */
  | { kind: 'signal'; green: [number, number]; since: number }
  | { kind: 'roundabout' };

/**
 * Nicht wählbar: `driveway` gilt automatisch an Zufahrten, `police` solange eine Streife winkt.
 */
export type Control =
  | SelectableControl
  | { kind: 'driveway'; minor: Dir[] }
  | { kind: 'police'; arm: Dir };

/** In der Rushhour gibt es Unfälle. */
export type Level = 'normal' | 'rushhour';
