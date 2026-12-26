import type { Color } from '../sim/types';

export const INK = '#1d2433';
export const PAPER = '#ffffff';
export const GRASS = '#d5e6cc';
export const LEAF = '#62a871';
export const LEAF_LIGHT = '#7fc28c';
export const TRUNK = '#9a7b5c';
export const ASPHALT = '#4b5365';
export const KERB = '#f4f6f3';
/** Seite des Gehsteigs, damit die Strasse etwas über der Wiese liegt */
export const KERB_SIDE = '#b9c8b4';
export const PATH = '#eceee6';
export const WALL = '#fbfaf6';
export const WINDOW = '#a9c4dc';
export const SHADOW = 'rgba(30,45,60,0.15)';
export const LINE = '#ffffff';
export const FLAME = '#ffd23f';
export const POLE = '#8a93a3';
export const SIGNAL = { green: '#1fcf84', yellow: '#ffb81f', red: '#f0424a' } as const;

export const PAINT: Record<Color, string> = {
  red: '#f4505a',
  blue: '#2f7bff',
  yellow: '#ffb70f',
  green: '#12a06a',
  purple: '#8457f0',
};

/** Bildzeichen auf der Farbe, auf Gelb dunkel, weil Weiss dort kaum zu sehen ist */
export const SYMBOL: Record<Color, string> = {
  red: LINE,
  blue: LINE,
  yellow: '#4a3300',
  green: LINE,
  purple: LINE,
};

/** Hellt eine Farbe (#rrggbb) auf, mit negativem `by` wird sie dunkler. Von -1 bis 1. */
export function shade(hex: string, by: number): string {
  const part = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(by < 0 ? v * (1 + by) : v + (255 - v) * by);
  };
  return `rgb(${part(1)},${part(3)},${part(5)})`;
}
