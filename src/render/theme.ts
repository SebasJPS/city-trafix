import type { Color } from '../sim/types';

export const INK = '#23262b';
export const PAPER = '#fff8ea';
export const GRASS = ['#79c25b', '#73bb56'] as const;
export const ASPHALT = '#5d636d';
export const KERB = '#f4efe2';
export const PATH = '#d9c9a0';
export const LINE = '#ffffff';
export const MIDDLE = '#ffd23f';
export const WALL = '#fff4dc';
export const WOOD = '#7a5230';
export const GLASS = '#8fd0f0';
export const POLE = '#8a8f96';
export const SHADE = 'rgba(20,60,20,0.24)';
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
