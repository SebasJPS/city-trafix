const KEY = 'city-trafix.highscore';

/** Bestwert aus diesem Browser, 0 wenn keiner lesbar ist. */
export function loadHighscore(): number {
  try {
    const value = Number(localStorage.getItem(KEY) ?? 0);
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** Speichert nur höhere Werte. Ohne Speicherzugriff passiert nichts. */
export function saveHighscore(score: number): void {
  if (score <= loadHighscore()) return;
  try {
    localStorage.setItem(KEY, String(score));
  } catch {
    // Privater Modus oder gesperrter Speicher: das Spiel läuft ohne Bestwert weiter.
  }
}
