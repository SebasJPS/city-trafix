import type { Game } from '../../src/sim/game';
import { laneOf, opposite, reverse } from '../../src/sim/network';
import type { Reward } from '../../src/sim/rewards';
import type { Dir, NodeId } from '../../src/sim/types';
import { junctionsOf } from './play';

const EVERY_S = 5;
const nextTurn = new WeakMap<Game, number>();

const worth = (r: Reward) => (r.signal ?? 0) + (r.roundabout ?? 0);

/** Einfacher Spieler: regelt alle 5 s die ungeregelte Kreuzung mit der längsten Wartezeit. */
export function autoPlay(game: Game): void {
  if (game.status === 'reward') {
    const [a, b] = game.offer!;
    game.chooseReward(worth(b) > worth(a) ? 1 : 0);
  }
  if (game.time < (nextTurn.get(game) ?? 0)) return;
  nextTurn.set(game, game.time + EVERY_S);

  const waiting = (n: NodeId, d: Dir): number =>
    game.traffic.carsOnLane(reverse(laneOf(n, d))).reduce((sum, c) => sum + c.waitedS, 0);
  const worst = junctionsOf(game)
    .filter((n) => {
      const c = game.controlAt(n);
      return c.kind === 'rightOfWay' && c.stops.length === 0;
    })
    .map((n) => ({ n, sum: game.net.streetArms(n).reduce<number>((s, d) => s + waiting(n, d), 0) }))
    .reduce((a, b) => (b.sum > a.sum ? b : a), { n: -1, sum: 0 }).n;
  if (worst < 0) return;

  const arms = game.net.streetArms(worst);
  const { inventory } = game;
  if (inventory.signal > 0) game.setControl(worst, { kind: 'signal', green: [5, 5], since: 0 });
  else if (inventory.roundabout > 0) game.setControl(worst, { kind: 'roundabout' });
  else if (inventory.priority > 0) {
    const main = arms.find((d) => arms.includes(opposite(d)))!;
    game.setControl(worst, { kind: 'priority', main: [main, opposite(main)] });
  }
}
