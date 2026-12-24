import { REWARDS } from './config';
import type { Rng } from './rng';

export type Item = 'stop' | 'priority' | 'signal' | 'roundabout' | 'oneWay' | 'road' | 'widen';
export type Inventory = Record<Item, number>;
export type Reward = Partial<Inventory>;

/** Zwei verschiedene Pakete zur Auswahl. */
export function offerRewards(week: number, rng: Rng): [Reward, Reward] {
  const first = week === 1 ? 0 : rng.int(0, REWARDS.length - 1);
  const second = (first + rng.int(1, REWARDS.length - 1)) % REWARDS.length;
  return [{ ...REWARDS[first] }, { ...REWARDS[second] }];
}
