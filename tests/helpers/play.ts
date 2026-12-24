import { DT } from '../../src/sim/config';
import type { Game } from '../../src/sim/game';
import type { NodeId } from '../../src/sim/types';

export function junctionsOf(game: Game): NodeId[] {
  return Array.from({ length: 640 }, (_, n) => n).filter((n) => game.net.isJunction(n));
}

/** Spielt `seconds` Spielsekunden und nimmt immer die erste Belohnung. */
export function play(game: Game, seconds: number, each: () => void = () => {}): void {
  const until = game.time + seconds;
  while (game.time < until - DT / 2 && game.status !== 'over') {
    if (game.status === 'reward') game.chooseReward(0);
    each();
    game.step();
  }
}

/** Spielt weiter, ohne dass ein Rückstand das Spiel beendet. */
export function playCalm(game: Game, seconds: number, each: () => void = () => {}): void {
  play(game, seconds, () => {
    for (const d of game.destinations) d.overflow = 0;
    each();
  });
}

/** Stadt, die schon gewachsen ist und mindestens `count` Kreuzungen hat. */
export function grownUntil(game: Game, count: number): NodeId[] {
  for (let i = 0; i < 60 && junctionsOf(game).length < count; i++) playCalm(game, 10);
  return junctionsOf(game);
}
