import type { Pen } from './pen';
import { GRASS, SHADE, WOOD } from './theme';

export interface Plant {
  kind: 'tree' | 'flower' | 'pond';
  x: number;
  y: number;
  r: number;
  /** Farbe einer Blume */
  tint: number;
}

const PETALS = ['#ffffff', '#ffd23f', '#ff8fb0'] as const;
const SHORE = '#e9dcae';
const WATER = '#57b7e6';
const LEAVES = '#2f8a43';
const SUNLIT = '#46a457';
/** Von unten nach oben */
const PLANT_COLORS = [...PETALS, SHORE, WATER, SHADE, WOOD, LEAVES, SUNLIT];

/** Fester Zufallswert von 0 bis 1 pro Feld, damit beim Zeichnen nichts flackert. */
function chance(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * Was auf einem freien Feld wächst, von hinten nach vorn. Alles bleibt im Feld, damit es keine
 * Autos verdeckt. `open`: auch rundherum ist alles frei.
 */
export function plantsAt(x: number, y: number, open: boolean): Plant[] {
  const kind = chance(x, y, 1);
  if (kind < 0.42) return [];
  if (kind > 0.96 && open) return [{ kind: 'pond', x: x + 0.5, y: y + 0.5, r: 0.36, tint: 0 }];
  const many = (count: number, make: (i: number) => Plant) => Array.from({ length: count }, (_, i) => make(i));
  if (kind > 0.8) {
    return many(6, (i) => ({
      kind: 'flower',
      x: x + 0.12 + chance(x, y, i + 10) * 0.76,
      y: y + 0.12 + chance(x, y, i + 20) * 0.76,
      r: 0.045,
      tint: i % PETALS.length,
    }));
  }
  return many(1 + Math.floor(chance(x, y, 2) * 3), (i) => {
    const r = 0.18 + chance(x, y, i + 30) * 0.09;
    return {
      kind: 'tree' as const,
      x: x + r + chance(x, y, i + 40) * (1 - 2 * r),
      y: y + 1.3 * r + chance(x, y, i + 50) * (1 - 2.3 * r),
      r,
      tint: 0,
    };
  }).sort((a, b) => a.y - b.y);
}

/** Wiese mit leichtem Karo, `x1` und `y1` ausschliesslich */
export function drawGrass(pen: Pen, x0: number, y0: number, x1: number, y1: number): void {
  pen.box(x0, y0, x1 - x0, y1 - y0, 0, GRASS[0]);
  const checks = new Path2D();
  for (let y = y0; y < y1; y++) {
    for (let x = x0 + ((x0 + y) & 1); x < x1; x += 2) checks.rect(x, y, 1, 1);
  }
  pen.fill(checks, GRASS[1]);
}

/** Zeichnet alle Pflanzen Farbe für Farbe, das ist beim Zoomen viel schneller als einzeln. */
export function drawPlants(pen: Pen, plants: readonly Plant[]): void {
  const layers = new Map<string, Path2D>(PLANT_COLORS.map((color) => [color, new Path2D()]));
  const add = (color: string, x: number, y: number, rx: number, ry: number) => {
    const path = layers.get(color)!;
    path.moveTo(x + rx, y);
    path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  };
  for (const { kind, x, y, r, tint } of plants) {
    if (kind === 'flower') {
      add(PETALS[tint]!, x, y, r, r);
    } else if (kind === 'pond') {
      add(SHORE, x, y, r * 1.15, r * 0.8);
      add(WATER, x, y, r, r * 0.65);
    } else {
      add(SHADE, x, y + r * 0.72, r * 0.85, r * 0.28);
      layers.get(WOOD)!.rect(x - 0.035, y, 0.07, r * 0.8);
      add(LEAVES, x, y - r * 0.3, r, r);
      add(SUNLIT, x - r * 0.25, y - r * 0.5, r * 0.55, r * 0.55);
    }
  }
  for (const [color, path] of layers) pen.fill(path, color);
}
