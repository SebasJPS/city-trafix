import type { Pen } from './pen';
import { shade } from './theme';

export type Corner = readonly [number, number];

/** Ein Punkt in der Höhe `h` über dem Boden. In der schrägen Ansicht liegt er weiter hinten im Bild. */
export const up = ([x, y]: Corner, h: number): Corner => [x - h, y - h];
export const lift = (corners: readonly Corner[], h: number): Corner[] => corners.map((c) => up(c, h));

export const square = (x: number, y: number, r: number): Corner[] => [
  [x - r, y - r],
  [x + r, y - r],
  [x + r, y + r],
  [x - r, y + r],
];

/** Die zwei sichtbaren Wände eines quadratischen Hauses, das Licht kommt von links. */
export function walls(pen: Pen, x: number, y: number, r: number, h: number, color: string): void {
  const [, east, front, west] = square(x, y, r) as [Corner, Corner, Corner, Corner];
  pen.shape([west, front, up(front, h), up(west, h)], shade(color, -0.05));
  pen.shape([east, front, up(front, h), up(east, h)], shade(color, -0.19));
}
