import { PATROL_FROM_WEEK, PATROL_MAX, REWARDS } from './config';
import type { Rng } from './rng';

export type Item = 'stop' | 'priority' | 'signal' | 'roundabout' | 'oneWay' | 'road' | 'widen' | 'patrol';
export type Inventory = Record<Item, number>;
export type Reward = Partial<Inventory>;

/** Zwei verschiedene Pakete zur Auswahl. `patrols`: so viele Streifen gibt es schon. */
export function offerRewards(week: number, rng: Rng, patrols: number): [Reward, Reward] {
  const morePolice = week >= PATROL_FROM_WEEK && patrols < PATROL_MAX;
  const packs: Reward[] = REWARDS.filter((r) => morePolice || !('patrol' in r));
  const first = week === 1 ? 0 : rng.int(0, packs.length - 1);
  const second = (first + rng.int(1, packs.length - 1)) % packs.length;
  return [{ ...packs[first] }, { ...packs[second] }];
}
