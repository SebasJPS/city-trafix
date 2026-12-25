import { describe, expect, test } from 'vitest';
import { DT, PATROL_FROM_WEEK, POLICE_REST_S, POLICE_S } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { mayEnter } from '../src/sim/junctions';
import { laneOf, reverse } from '../src/sim/network';
import { offerRewards } from '../src/sim/rewards';
import { createRng } from '../src/sim/rng';
import type { Control, Dir, Movement } from '../src/sim/types';
import { grownUntil, playCalm } from './helpers/play';
import { assertNoOverlap } from './helpers/traffic';

const NAMES = 'NOSW';
const m = (s: string): Movement => ({ from: NAMES.indexOf(s[0]!) as Dir, to: NAMES.indexOf(s[1]!) as Dir });
const waiting = (s: string) => ({ movement: m(s), waitedS: 1, stoppedS: 1 });

function town() {
  const game = new Game(4);
  const nodes = grownUntil(game, 3);
  return { game, nodes, n: nodes[0]! };
}

describe('Winken', () => {
  const north: Control = { kind: 'police', arm: 0 };

  test('die gewinkte Kolonne fährt vor allen, die ihren Weg kreuzen', () => {
    expect(mayEnter(north, waiting('NS'), [waiting('WO')], [], 0)).toBe(true);
    expect(mayEnter(north, waiting('WO'), [waiting('NS')], [], 0)).toBe(false);
    expect(mayEnter(north, waiting('NO'), [waiting('SN')], [], 0)).toBe(true); // auch links
    expect(mayEnter(north, waiting('SN'), [waiting('NS')], [], 0)).toBe(true);
  });

  test('niemand fährt in eine belegte Kreuzung', () => {
    expect(mayEnter(north, waiting('NS'), [], [m('WO')], 0)).toBe(false);
  });
});

describe('Streife', () => {
  test('eine ist von Anfang an da, regelt eine Weile, macht Pause und ist wieder bereit', () => {
    const { game, nodes, n } = town();
    expect(game.inventory.patrol).toBe(1);
    expect(game.sendPatrol(n)).toEqual({ ok: true });
    expect(game.inventory.patrol).toBe(0);
    expect(game.controlAt(n).kind).toBe('police');
    expect(game.ruleAt(n).kind).toBe('rightOfWay');
    expect(game.sendPatrol(nodes[1]!)).toEqual({ ok: false, reason: 'noPatrol' });
    playCalm(game, POLICE_S - 1);
    expect(game.controlAt(n).kind).toBe('police');
    playCalm(game, 2);
    expect(game.controlAt(n).kind).toBe('rightOfWay');
    expect(game.sendPatrol(n)).toEqual({ ok: false, reason: 'noPatrol' });
    playCalm(game, POLICE_REST_S);
    expect(game.inventory.patrol).toBe(1);
    expect(game.sendPatrol(nodes[1]!)).toEqual({ ok: true });
  });

  test('nur an Kreuzungen, nicht doppelt und nicht am Kreisel', () => {
    const { game, nodes, n } = town();
    game.inventory.patrol = 2;
    const plainStreet = game.net.streetArms(n).map((d) => n + [-32, 1, 32, -1][d]!).find((k) => !game.net.isJunction(k))!;
    expect(game.sendPatrol(plainStreet)).toEqual({ ok: false, reason: 'notJunction' });
    game.sendPatrol(n);
    expect(game.sendPatrol(n)).toEqual({ ok: false, reason: 'alreadyThere' });
    game.inventory.roundabout = 1;
    game.setControl(nodes[1]!, { kind: 'roundabout' });
    expect(game.sendPatrol(nodes[1]!)).toEqual({ ok: false, reason: 'selfRegulated' });
    expect(game.inventory.patrol).toBe(1);
  });

  test('sie winkt die längste Kolonne', () => {
    const { game, n } = town();
    game.sendPatrol(n);
    let checked = 0;
    playCalm(game, POLICE_S - 1, () => {
      assertNoOverlap(game.traffic);
      const c = game.controlAt(n);
      if (c.kind !== 'police') return;
      const queue = (d: Dir) =>
        game.net.segment(reverse(laneOf(n, d))).reduce((s, l) => s + game.traffic.carsOnLane(l).length, 0);
      const longest = Math.max(...game.net.streetArms(n).map(queue));
      if (longest > 0) checked++;
      // Nach jedem Wechsel gilt die Wahl eine kurze Zeit.
      if (longest - queue(c.arm) > 6) throw new Error('winkt die falsche Kolonne');
    });
    expect(checked).toBeGreaterThan(100);
  });

  test('ein Unfall wird zuerst geräumt, dann winkt sie', () => {
    const game = new Game(3, 'rushhour');
    for (let i = 0; i < 600 && game.accidents.active.size === 0; i++) playCalm(game, 1);
    const [n] = [...game.accidents.active.keys()];
    expect(game.sendPatrol(n!)).toEqual({ ok: true });
    expect(game.controlAt(n!).kind).not.toBe('police');
    playCalm(game, 8);
    expect(game.accidents.at(n!)).toBeNull();
    expect(game.controlAt(n!).kind).toBe('police');
  });
});

describe('zweite Streife', () => {
  const offers = (week: number, patrols: number) =>
    Array.from({ length: 200 }, (_, i) => offerRewards(week, createRng(i), patrols)).flat();

  test('kommt später als Belohnung und höchstens einmal', () => {
    expect(offers(PATROL_FROM_WEEK, 1).some((r) => r.patrol === 1)).toBe(true);
    expect(offers(PATROL_FROM_WEEK - 1, 1).some((r) => r.patrol)).toBe(false);
    expect(offers(PATROL_FROM_WEEK, 2).some((r) => r.patrol)).toBe(false);
  });

  test('zählt auch, wenn die erste gerade im Einsatz ist', () => {
    const { game, nodes } = town();
    game.sendPatrol(nodes[0]!);
    game.inventory.patrol = 1;
    expect(game.sendPatrol(nodes[1]!)).toEqual({ ok: true });
    expect(game.patrolCount).toBe(2);
    playCalm(game, POLICE_S + POLICE_REST_S + 2 * DT);
    expect(game.inventory.patrol).toBe(2);
  });
});
