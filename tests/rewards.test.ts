import { expect, test } from 'vitest';
import { REWARDS } from '../src/sim/config';
import { offerRewards } from '../src/sim/rewards';
import { createRng } from '../src/sim/rng';

test('zwei verschiedene Belohnungen, in Woche 1 ist das Ampelpaket dabei', () => {
  for (let seed = 0; seed < 100; seed++) {
    const rng = createRng(seed);
    const first = offerRewards(1, rng, 1);
    expect(first).toContainEqual({ signal: 2 });
    for (const [a, b] of [first, offerRewards(2, rng, 1), offerRewards(7, rng, 1)]) {
      expect(a).not.toEqual(b);
    }
  }
});

test('später kommen alle Pakete vor', () => {
  const rng = createRng(1);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) for (const r of offerRewards(3, rng, 1)) seen.add(JSON.stringify(r));
  expect(seen.size).toBe(REWARDS.length);
});
