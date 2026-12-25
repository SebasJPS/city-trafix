import type { Pen } from './pen';
import type { Point } from './pose';
import { BUSH } from './theme';

export interface Bush extends Point {
  r: number;
}

/** Fester Zufallswert von 0 bis 1 pro Feld, damit beim Zeichnen nichts flackert. */
function chance(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Auf wenigen Feldern wächst ein Busch. Er bleibt im Feld, damit er keine Autos verdeckt. */
export function bushAt(x: number, y: number): Bush | null {
  if (chance(x, y, 1) < 0.93) return null;
  const r = 0.2 + chance(x, y, 3) * 0.08;
  const shift = (salt: number) => 0.5 + (chance(x, y, salt) - 0.5) * 0.3;
  return { x: x + shift(4), y: y + shift(5), r };
}

export function drawBushes(pen: Pen, bushes: readonly Bush[]): void {
  const path = new Path2D();
  for (const { x, y, r } of bushes) {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, 2 * Math.PI);
  }
  pen.fill(path, BUSH);
}
