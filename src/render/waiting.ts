import { OVERFLOW_S, PIN_LIMIT } from '../sim/config';

export interface Waiting {
  /** Volle Felder der Leiste, höchstens PIN_LIMIT */
  filled: number;
  /** `over`: überfüllt, die Zeit läuft ab */
  level: 'calm' | 'busy' | 'over';
  /** Sekunden, die bei Überfüllung bis zum Spielende bleiben, null bei voller Reserve */
  secondsLeft: number | null;
}

/** Was die Leiste unter einem Ziel zeigt. Nach einer Überfüllung bleibt die knappe Restzeit sichtbar, bis sie sich erholt hat. */
export function waiting(pins: number, overflow: number): Waiting {
  const over = pins > PIN_LIMIT;
  return {
    filled: Math.min(pins, PIN_LIMIT),
    level: over ? 'over' : overflow > 0 || pins >= PIN_LIMIT - 1 ? 'busy' : 'calm',
    secondsLeft: over || overflow > 0 ? Math.ceil((1 - overflow) * OVERFLOW_S - 1e-6) : null,
  };
}
