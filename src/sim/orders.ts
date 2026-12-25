import { CALM_ALL_MIN, ORDER_BONUS, PATIENCE_S, PIN_LIMIT } from './config';
import type { Reward } from './rewards';
import type { Rng } from './rng';
import type { Color } from './types';

export type OrderGoal =
  /** An keinem Ziel dieser Farbe warten mehr als `limit`. */
  | { kind: 'calm'; color: Color; limit: number }
  /** An gar keinem Ziel warten mehr als `limit`. */
  | { kind: 'calmAll'; limit: number }
  /** Kein Auto steht länger als `limit` Sekunden. */
  | { kind: 'patience'; limit: number }
  | { kind: 'noPatrol' }
  | { kind: 'noAccident' };

/** Freiwillige Aufgabe für eine Woche: etwas darf bis zum Schluss nicht passieren. */
export interface Order {
  goal: OrderGoal;
  bonus: Reward;
  state: 'open' | 'done' | 'failed';
}

/** Was für einen Auftrag zählt. */
export interface WeekStats {
  destinations: readonly { color: Color; pins: number }[];
  /** So lange steht das Auto, das gerade am längsten wartet, in Sekunden. */
  longestWait: number;
  /** Seit Wochenbeginn */
  patrols: number;
  accidents: number;
}

const most = (s: WeekStats, color?: Color): number =>
  Math.max(0, ...s.destinations.filter((d) => !color || d.color === color).map((d) => d.pins));

/** Stellt einen Auftrag, der zu Beginn der Woche noch zu schaffen ist, von anderer Art als der letzte. */
export function offerOrder(rng: Rng, week: number, s: WeekStats, rushhour: boolean, last: OrderGoal['kind'] | null): Order {
  const limit = 1 + Math.ceil(week / 2);
  const calm = [...new Set(s.destinations.map((d) => d.color))].filter((c) => most(s, c) < limit);
  const [early, late] = PATIENCE_S;
  const goals: OrderGoal[] = [
    { kind: 'noPatrol' },
    { kind: 'patience', limit: week < 6 ? early : late },
    { kind: 'calmAll', limit: Math.min(PIN_LIMIT, Math.max(CALM_ALL_MIN, week - 1)) },
  ];
  if (calm.length > 0) goals.push({ kind: 'calm', color: rng.pick(calm), limit: Math.min(PIN_LIMIT, limit) });
  if (rushhour) goals.push({ kind: 'noAccident' });
  // Was schon halb ausgeschöpft ist, wäre gleich zu Beginn verloren. Ohne Polizei geht immer.
  const possible = goals.filter((g) => progressOf(g, s).now <= progressOf(g, s).limit / 2 + 1);
  const fresh = possible.filter((g) => g.kind !== last);
  const goal = rng.pick(fresh.length > 0 ? fresh : possible);
  return { goal, bonus: { ...rng.pick(ORDER_BONUS) }, state: 'open' };
}

/** Aktueller Wert und was höchstens erlaubt ist */
export function progressOf(goal: OrderGoal, s: WeekStats): { now: number; limit: number } {
  switch (goal.kind) {
    case 'calm':
      return { now: most(s, goal.color), limit: goal.limit };
    case 'calmAll':
      return { now: most(s), limit: goal.limit };
    case 'patience':
      return { now: s.longestWait, limit: goal.limit };
    case 'noPatrol':
      return { now: s.patrols, limit: 0 };
    case 'noAccident':
      return { now: s.accidents, limit: 0 };
  }
}
