import type { Color } from '../sim/types';

export const INK = '#23262b';
export const PAPER = '#fff8ea';
export const GRASS = '#b7d8a0';
export const BUSH = '#93c47e';
export const ASPHALT = '#6b727e';
export const KERB = '#e1edd6';
export const PATH = '#d3dcc0';
export const LINE = '#ffffff';
export const FLAME = '#ffd23f';
export const POLE = '#8a8f96';
export const SIGNAL = { green: '#22c268', yellow: '#ffc21a', red: '#e4412f' } as const;

export const PAINT: Record<Color, string> = {
  red: '#e4412f',
  blue: '#2f86dd',
  yellow: '#ffc21a',
  green: '#1f8f4e',
  purple: '#9150c8',
};
export const PAINT_DARK: Record<Color, string> = {
  red: '#ad2a1c',
  blue: '#1d5ea3',
  yellow: '#cf9400',
  green: '#136337',
  purple: '#66329a',
};

/** Bildzeichen auf der Farbe, auf Gelb dunkel, weil Weiss dort kaum zu sehen ist */
export const SYMBOL: Record<Color, string> = {
  red: LINE,
  blue: LINE,
  yellow: '#5a3d00',
  green: LINE,
  purple: LINE,
};
