import { beforeAll, describe, expect, test } from 'vitest';
import { DT } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { createStartCity, growBuilding, growStreet } from '../src/sim/growth';
import { defaultControl } from '../src/sim/junctions';
import { laneOf, laneTo, reverse } from '../src/sim/network';
import { createRng } from '../src/sim/rng';
import { Traffic } from '../src/sim/traffic';
import type { Level } from '../src/sim/types';
import { autoPlay } from './helpers/autoPlayer';
import { junctionsOf } from './helpers/play';
import { assertNoOverlap, spawn } from './helpers/traffic';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const MAX_S = 20 * 60;

function survive(seed: number, act: (g: Game) => void, level: Level = 'normal'): number {
  const g = new Game(seed, level);
  while (g.status !== 'over' && g.time < MAX_S) {
    act(g);
    g.step();
  }
  return g.time;
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

/** Regelt nichts, verbreitert aber alle 30 s die vollste Zufahrt der Kreuzung mit der längsten Wartezeit. */
function widenOnly(): (g: Game) => void {
  let next = 60;
  return (g) => {
    if (g.status === 'reward') g.chooseReward(0);
    if (g.time < next || g.status !== 'running') return;
    const waiting = (l: number) => g.traffic.carsOnLane(l).reduce((s, c) => s + c.waitedS, 0);
    let best = { lane: -1, sum: 0 };
    for (const n of junctionsOf(g)) {
      const into = g.net.streetArms(n).map((d) => reverse(laneOf(n, d)));
      const total = into.reduce((s, l) => s + waiting(l), 0);
      for (const lane of into) {
        if (total > 0 && !g.net.isWide(lane) && total + waiting(lane) > best.sum) best = { lane, sum: total + waiting(lane) };
      }
    }
    if (best.lane < 0) return;
    next = g.time + 30;
    g.inventory.widen = 1;
    g.toggleWide(best.lane);
  };
}

const idlePlayer = (g: Game) => void (g.status === 'reward' && g.chooseReward(0));

/** Regelt nichts, schickt aber jede freie Streife zu Unfällen, Warnungen oder der längsten Wartezeit. */
function policeOnly(g: Game): void {
  idlePlayer(g);
  if (g.status !== 'running' || g.inventory.patrol < 1 || Math.round(g.time / DT) % 30 !== 0) return;
  const waiting = (n: number) =>
    g.net.streetArms(n).reduce<number>((s, d) => s + g.traffic.carsOnLane(reverse(laneOf(n, d))).reduce((t, c) => t + c.waitedS, 0), 0);
  const worth = (n: number) =>
    n < 0 ? 0 : (g.accidents.at(n) ? 2000 : g.accidents.isDangerous(n) ? 1000 : 0) + waiting(n);
  const n = junctionsOf(g).reduce((a, b) => (worth(b) > worth(a) ? b : a), -1);
  if (n >= 0 && worth(n) > 20) g.sendPatrol(n);
}

describe('Balance über 10 Startwerte', () => {
  let idle: number[];
  let ruled: number[];
  let widened: number[];
  let rush: Record<'idle' | 'police' | 'ruled', number[]>;
  beforeAll(() => {
    idle = SEEDS.map((s) => survive(s, idlePlayer));
    ruled = SEEDS.map((s) => survive(s, autoPlay));
    widened = SEEDS.map((s) => survive(s, widenOnly()));
    rush = {
      idle: SEEDS.map((s) => survive(s, idlePlayer, 'rushhour')),
      police: SEEDS.map((s) => survive(s, policeOnly, 'rushhour')),
      ruled: SEEDS.map((s) => survive(s, autoPlay, 'rushhour')),
    };
  }, 180_000);

  test('Regeln lohnen sich', () => {
    expect(median(ruled)).toBeGreaterThanOrEqual(1.3 * median(idle));
  });

  test('Ausbauen hilft, ersetzt aber keine Regeln', () => {
    expect(mean(widened)).toBeGreaterThan(1.1 * mean(idle));
    expect(mean(widened)).toBeLessThan(mean(ruled));
  });

  test('Rushhour ist schwerer, Regeln lohnen sich dort erst recht', () => {
    expect(mean(rush.idle)).toBeLessThan(0.95 * mean(idle));
    expect(mean(rush.ruled)).toBeGreaterThan(1.3 * mean(rush.idle));
    expect(Math.min(...rush.idle)).toBeGreaterThan(120);
  });

  test('die Polizei hilft, ersetzt aber keine Regeln', () => {
    expect(mean(rush.police)).toBeGreaterThan(1.05 * mean(rush.idle));
    expect(mean(rush.police)).toBeLessThan(0.9 * mean(rush.ruled));
  });

  test('Einstieg ist fair', () => {
    expect(Math.min(...idle)).toBeGreaterThan(120);
  });

  test('ohne Eingriffe wird es bald eng', () => {
    expect(median(idle)).toBeLessThan(7 * 60);
    expect(Math.max(...idle)).toBeLessThan(MAX_S);
  });
});

test('200 Autos rechnen schnell genug und bleiben kollisionsfrei', () => {
  const rng = createRng(1);
  const area = { x0: 0, y0: 0, x1: 31, y1: 19 };
  const { net, buildings } = createStartCity(rng);
  for (let i = 0; i < 120; i++) {
    if (i % 2 === 0) growStreet(net, rng, area, () => true);
    const kind = i % 10 === 0 ? 'dest' : 'house';
    const b = growBuilding(net, buildings, rng, area, kind, 'red', () => true);
    if (b) buildings.push(b);
  }
  const houses = buildings.filter((b) => b.kind === 'house');
  const dests = buildings.filter((b) => b.kind === 'dest');
  const traffic = new Traffic(net, (n) => defaultControl(net, n));
  let peak = 0;
  let ms = 0;
  for (let i = 0; i < 60 / DT; i++) {
    for (let k = 0; k < 5 && traffic.cars.length < 200; k++) {
      spawn(net, traffic, rng.pick(houses).node, rng.pick(dests).node);
    }
    const start = performance.now();
    traffic.step(DT, i * DT);
    ms += performance.now() - start;
    peak = Math.max(peak, traffic.cars.length);
    if (i % 30 === 0) assertNoOverlap(traffic);
  }
  expect(peak).toBe(200);
  expect(ms).toBeLessThan(6000);
});

/** Setzt zusätzlich alle `every` Sekunden irgendeine Einbahn, also auch ungeschickte. */
function withRandomOneWays(seed: number, every = 10): (g: Game) => void {
  const rng = createRng(seed + 1000);
  let next = every;
  return (g) => {
    autoPlay(g);
    if (g.time < next || g.status !== 'running') return;
    next += every;
    g.inventory.oneWay = Math.max(1, g.inventory.oneWay);
    const lanes = Array.from({ length: 640 }, (_, n) => n).flatMap((n) =>
      g.net.streetArms(n).map((d) => laneOf(n, d)),
    );
    g.cycleOneWay(rng.pick(lanes));
  };
}

describe('ein Stau löst sich auf, wenn keine neuen Autos kommen', () => {
  test.each([
    ['ohne Einbahnen', () => autoPlay],
    ['mit zufälligen Einbahnen', (seed: number) => withRandomOneWays(seed)],
  ])('%s', (_name, player) => {
    const left = Array.from({ length: 16 }, (_, seed) => {
      const g = new Game(seed);
      const act = player(seed);
      while (g.status !== 'over' && g.time < MAX_S) {
        act(g);
        g.step();
      }
      for (let i = 0; i < 600 / DT && g.traffic.cars.length > 0; i++) {
        g.traffic.step(DT, g.time + i * DT);
        if (i % 30 === 0) assertNoOverlap(g.traffic);
      }
      return g.traffic.cars.length;
    });
    expect(left).toEqual(left.map(() => 0));
  });
});

test('kein Auto bekommt an einer Kreuzung Einfahrt gegen eine Einbahn', () => {
  let checked = 0;
  for (let seed = 0; seed < 40; seed++) {
    const g = new Game(seed);
    const act = withRandomOneWays(seed, 1.5);
    const known = new Map<number, number | null>();
    while (g.status !== 'over' && g.time < 500) {
      act(g);
      g.step();
      for (const c of g.traffic.cars) {
        if (c.granted !== null && known.get(c.id) !== c.granted && g.net.isJunction(c.granted)) {
          const i = laneTo(c.route[c.leg]!) === c.granted ? c.leg + 1 : c.leg;
          expect(g.net.isOpen(c.route[i]!)).toBe(true);
          checked++;
        }
        known.set(c.id, c.granted);
      }
    }
  }
  expect(checked).toBeGreaterThan(1000);
});
