import { type Network, nodeAt } from '../sim/network';
import type { Pen } from './pen';
import type { Point } from './pose';
import { LEAF, LEAF_LIGHT, SHADOW, shade, TRUNK } from './theme';

export interface Tree extends Point {
  /** Grösse der Krone */
  r: number;
  kind: 'round' | 'pine';
}

/** Fester Zufallswert von 0 bis 1 pro Feld, damit beim Zeichnen nichts flackert. */
export function chance(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Auf wenigen Feldern steht ein Baum. */
export function treeAt(x: number, y: number): Tree | null {
  if (chance(x, y, 1) < 0.93) return null;
  const r = 0.2 + chance(x, y, 3) * 0.08;
  const shift = (salt: number) => 0.5 + (chance(x, y, salt) - 0.5) * 0.3;
  return { x: x + shift(4), y: y + shift(5), r, kind: chance(x, y, 6) < 0.3 ? 'pine' : 'round' };
}

/** Was hier steht, verdeckt die Felder dahinter. Sind dort Strassen, sähe man die Autos nicht. */
export function hidesStreet(net: Network, x: number, y: number): boolean {
  return ([[x - 1, y], [x, y - 1], [x - 1, y - 1]] as const).some(([a, b]) => {
    const n = nodeAt(a, b);
    return n >= 0 && net.isStreet(n);
  });
}

export function drawTreeShadow(pen: Pen, { x, y, r }: Tree): void {
  pen.ellipse({ x: x + 0.14, y: y + 0.02 }, r * 1.3, r * 0.9, SHADOW);
}

export function drawTree(pen: Pen, tree: Tree): void {
  const { r } = tree;
  pen.upright(tree, () => {
    pen.box(-0.03, -0.2, 0.06, 0.22, 0.02, TRUNK);
    if (tree.kind === 'pine') {
      for (const [y, w] of [[-0.12, 1], [-0.32, 0.78]] as const) {
        pen.shape([[-r * w, y], [0, y - 0.42], [0, y]], LEAF);
        pen.shape([[r * w, y], [0, y - 0.42], [0, y]], shade(LEAF, -0.16));
      }
      return;
    }
    pen.dot({ x: 0, y: -0.4 }, r * 1.15, LEAF);
    pen.dot({ x: -0.05, y: -0.45 }, r * 0.8, LEAF_LIGHT);
  });
}
