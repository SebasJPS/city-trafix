import type { Color } from '../sim/types';

export const INK = '#33302b';
export const GROUND = '#efe8da';
export const ROAD = '#fffdf8';
export const ROAD_EDGE = '#d8cdb8';
export const MARK = '#a9b4b8';
export const SIGNAL = { green: '#2fa36b', yellow: '#f0b429', red: '#e0483e' } as const;

export const PAINT: Record<Color, string> = {
  red: '#e2574c',
  blue: '#3b82b8',
  yellow: '#e9a820',
  green: '#4a9c6d',
  purple: '#8a63a8',
};
export const PAINT_DARK: Record<Color, string> = {
  red: '#b53f36',
  blue: '#2a628d',
  yellow: '#b98110',
  green: '#357650',
  purple: '#684881',
};
