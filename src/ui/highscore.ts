import type { Level } from '../sim/types';

const KEY: Record<Level, string> = {
  normal: 'city-trafix.highscore',
  rushhour: 'city-trafix.highscore.rushhour',
};

/** Bestwert aus diesem Browser, 0 wenn keiner lesbar ist. */
export function loadHighscore(level: Level = 'normal'): number {
  try {
    const value = Number(localStorage.getItem(KEY[level]) ?? 0);
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** Speichert nur höhere Werte. Ohne Speicherzugriff passiert nichts. */
export function saveHighscore(score: number, level: Level = 'normal'): void {
  if (score <= loadHighscore(level)) return;
  try {
    localStorage.setItem(KEY[level], String(score));
  } catch {
    // Privater Modus oder gesperrter Speicher: das Spiel läuft ohne Bestwert weiter.
  }
}

/** Sichert den laufenden Stand, wenn die Seite verlassen oder in den Hintergrund gelegt wird. */
export function saveOnLeave(score: () => number, level: () => Level = () => 'normal'): void {
  const save = () => saveHighscore(score(), level());
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
}
