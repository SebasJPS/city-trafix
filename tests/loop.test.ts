import { expect, test } from 'vitest';
import { Loop } from '../src/loop';

function setup() {
  const count = { steps: 0, draws: 0 };
  const loop = new Loop(
    () => count.steps++,
    () => count.draws++,
  );
  return { loop, count };
}

test('Hintergrund-Tab holt verpasste Zeit nicht nach', () => {
  const { loop, count } = setup();
  loop.frame(0);
  loop.frame(60_000);
  expect(count.steps).toBeGreaterThan(0);
  expect(count.steps).toBeLessThanOrEqual(8);
});

test('eine Sekunde ergibt 30 Schritte, bei dreifachem Tempo 90', () => {
  for (const [speed, steps] of [[1, 30], [3, 90]] as const) {
    const { loop, count } = setup();
    loop.speed = speed;
    for (let i = 0; i <= 60; i++) loop.frame((i * 1000) / 60);
    expect(Math.abs(count.steps - steps)).toBeLessThanOrEqual(1);
  }
});

test('Pause zeichnet weiter, rechnet aber nicht', () => {
  const { loop, count } = setup();
  loop.speed = 0;
  loop.frame(0);
  loop.frame(100);
  loop.frame(200);
  expect(count).toEqual({ steps: 0, draws: 3 });
});
