import { expect, test } from 'vitest';
import { createRng } from '../src/sim/rng';

const draw = (seed: number) => {
  const r = createRng(seed);
  return Array.from({ length: 100 }, () => r.next());
};

test('gleicher Startwert ergibt gleiche Folge', () => {
  expect(draw(7)).toEqual(draw(7));
  expect(draw(7)).not.toEqual(draw(8));
});

test('int liegt in den Grenzen und erreicht beide', () => {
  const r = createRng(1);
  const seen = new Set(Array.from({ length: 300 }, () => r.int(2, 5)));
  expect([...seen].sort()).toEqual([2, 3, 4, 5]);
});
