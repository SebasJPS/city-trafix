import type { Game } from '../sim/game';
import type { Order } from '../sim/orders';
import { t } from './i18n';

/** Erklärt Neues beim ersten Auftreten, einmal pro Partie, und meldet verpasste Aufträge. */
export class Hints {
  private warned = false;
  private crashed = false;
  private missed: Order | null = null;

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
    if (game.order?.state === 'failed' && this.missed !== game.order) {
      this.missed = game.order;
      return t().hint.missed;
    }
    return null;
  }
}
