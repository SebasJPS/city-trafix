/** y * GRID_W + x */
export type NodeId = number;
/** 0 = N, 1 = O, 2 = S, 3 = W */
export type Dir = 0 | 1 | 2 | 3;
/** Gerichtete Spur: from * 4 + dir */
export type LaneId = number;
export type Color = 'red' | 'blue' | 'yellow' | 'green' | 'purple';
