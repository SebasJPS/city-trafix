import type { Level } from '../sim/types';
import { t } from './i18n';
import { STAR_ICON } from './icons';
import { read, write } from './storage';

const KEY = 'city-trafix.stars';
export const STARS = [1, 2, 3] as const;

/** Beste Sterne einer Stufe in diesem Browser, 0 solange noch keine Stadt geschafft ist. */
export function loadStars(level: Level): number {
  const value = Number(read(`${KEY}.${level}`));
  return STARS.find((s) => s === value) ?? 0;
}

export function saveStars(level: Level, stars: number): void {
  if (stars > loadStars(level)) write(`${KEY}.${level}`, String(stars));
}

/** Drei Sterne, die ersten `count` gefüllt */
export function starRow(count: number): string {
  const stars = STARS.map((s) => `<i class="${s <= count ? 'full' : ''}">${STAR_ICON}</i>`).join('');
  return `<span class="stars" role="img" aria-label="${t().goal.stars(count)}">${stars}</span>`;
}
