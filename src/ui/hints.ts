import type { Game } from '../sim/game';

const FIRST_WARNING = 'Warnzeichen: hier kracht es bald. Eine feste Regel oder eine Streife hilft.';
const FIRST_ACCIDENT = 'Unfall! Tippe auf die Kreuzung und schick eine Streife, sie räumt schneller.';

/** Erklärt Neues beim ersten Auftreten, einmal pro Partie. */
export class Hints {
  private warned = false;
  private crashed = false;

  next(game: Game): string | null {
    const { accidents } = game;
    if (!this.warned && accidents.hasWarning) {
      this.warned = true;
      return FIRST_WARNING;
    }
    if (!this.crashed && accidents.active.size > 0) {
      this.crashed = true;
      return FIRST_ACCIDENT;
    }
    return null;
  }
}
