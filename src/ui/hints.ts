import type { Game } from '../sim/game';
import { t } from './i18n';

/** Erklärt Neues beim ersten Auftreten, einmal pro Partie. */
export class Hints {
  private warned = false;
  private crashed = false;

  next(game: Game): string | null {
    const { accidents } = game;
    if (!this.warned && accidents.hasWarning) {
      this.warned = true;
      return t().hint.warning;
    }
    if (!this.crashed && accidents.active.size > 0) {
      this.crashed = true;
      return t().hint.accident;
    }
    return null;
  }
}
