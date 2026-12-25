import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import type { Order } from '../src/sim/orders';
import { Hints } from '../src/ui/hints';
import { playCalm } from './helpers/play';

test('erklärt die erste Warnung und den ersten Unfall je einmal, beides in dieser Reihenfolge', () => {
  const game = new Game(3, 'rushhour');
  const hints = new Hints();
  const shown: string[] = [];
  playCalm(game, 480, () => {
    const text = hints.next(game);
    if (text && !text.includes('Auftrag')) shown.push(text);
  });
  expect(shown).toHaveLength(2);
  expect(shown[0]).toContain('Warnzeichen');
  expect(shown[1]).toContain('Unfall');
});

test('ohne Rushhour gibt es keine Hinweise dazu', () => {
  const game = new Game(3);
  const hints = new Hints();
  playCalm(game, 300, () => expect(hints.next(game) ?? 'Auftrag').toContain('Auftrag'));
});

test('meldet, wenn der Auftrag verpasst ist, einmal pro Auftrag', () => {
  const game = new Game(3);
  const hints = new Hints();
  const order = (): Order => ({ goal: { kind: 'noPatrol' }, bonus: { signal: 1 }, state: 'open' });
  game.order = order();
  expect(hints.next(game)).toBeNull();
  game.order.state = 'failed';
  expect(hints.next(game)).toContain('Auftrag verpasst');
  expect(hints.next(game)).toBeNull();
  game.order = order();
  expect(hints.next(game)).toBeNull();
  game.order.state = 'failed';
  expect(hints.next(game)).toContain('Auftrag verpasst');
});
