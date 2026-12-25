import { describe, expect, test } from 'vitest';
import { Accidents } from '../src/sim/accidents';
import { ACCIDENT_NOTICE, ACCIDENT_S, DT, POLICE_CLEARS } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { laneDir, laneFrom, laneOf, laneTo, opposite } from '../src/sim/network';
import { createRng } from '../src/sim/rng';
import type { Control } from '../src/sim/types';
import { junctionsOf, play, playCalm } from './helpers/play';
import { assertNoOverlap, type Cross, cross, feeder, movementAt, spawn, widenAll } from './helpers/traffic';

const plain: Control = { kind: 'rightOfWay', stops: [] };

interface Run {
  warned: number | null;
  crashed: number | null;
  count: number;
}

/** Volle Kreuzung mit Unfällen, prüft jeden Schritt auf Überlappung. */
function busy(x: Cross, control: Control, seconds: number, policed = false, each: (a: Accidents, t: number) => void = () => {}): Run {
  const accidents = new Accidents(x.net, x.traffic, () => control);
  const feed = feeder(x);
  const run: Run = { warned: null, crashed: null, count: 0 };
  let before = false;
  for (let i = 0; i < seconds / DT; i++) {
    const t = i * DT;
    feed();
    x.traffic.step(DT, t);
    accidents.step(DT, t, () => policed);
    assertNoOverlap(x.traffic);
    if (accidents.isDangerous(x.center)) run.warned ??= t;
    const now = accidents.at(x.center) !== null;
    if (now && !before) {
      run.count++;
      run.crashed ??= t;
    }
    before = now;
    each(accidents, t);
  }
  return run;
}

/** Bis zum ersten Unfall, dann weiter mit der übergebenen Funktion. */
function untilCrash(x: Cross): { accidents: Accidents; time: number; feed: () => void } {
  const accidents = new Accidents(x.net, x.traffic, () => plain);
  const feed = feeder(x);
  let time = 0;
  while (accidents.at(x.center) === null && time < 300) {
    feed();
    x.traffic.step(DT, time);
    accidents.step(DT, time, () => false);
    time += DT;
  }
  return { accidents, time, feed };
}

describe('Risiko', () => {
  test('eine volle Kreuzung mit rechts vor links warnt zuerst, dann kracht es', () => {
    const run = busy(cross(plain), plain, 180);
    expect(run.warned).not.toBeNull();
    expect(run.crashed).not.toBeNull();
    expect(run.crashed! - run.warned!).toBeGreaterThanOrEqual(ACCIDENT_NOTICE - DT);
  });

  test.each<[string, Control]>([
    ['Stopp', { kind: 'rightOfWay', stops: [1, 3] }],
    ['Vorfahrt', { kind: 'priority', main: [0, 2] }],
    ['Ampel', { kind: 'signal', green: [5, 5], since: 0 }],
    ['Kreisel', { kind: 'roundabout' }],
  ])('%s senkt das Risiko deutlich', (_name, control) => {
    const open = busy(cross(plain), plain, 300).count;
    expect(open).toBeGreaterThanOrEqual(3);
    expect(busy(cross(control), control, 300).count).toBeLessThanOrEqual(open / 3);
  });

  test('wenig Verkehr ist ungefährlich', () => {
    const x = cross(plain);
    const accidents = new Accidents(x.net, x.traffic, () => plain);
    for (let i = 0; i < 300 / DT; i++) {
      if (i % (15 / DT) === 0) {
        spawn(x.net, x.traffic, x.ends[0]!, x.ends[2]!);
        spawn(x.net, x.traffic, x.ends[1]!, x.ends[3]!);
      }
      x.traffic.step(DT, i * DT);
      accidents.step(DT, i * DT, () => false);
      expect(accidents.isDangerous(x.center)).toBe(false);
    }
  });

  test('unter Aufsicht der Polizei passiert nichts', () => {
    expect(busy(cross(plain), plain, 180, true)).toMatchObject({ warned: null, crashed: null });
  });
});

describe('Unfall', () => {
  test('zwei Autos stehen auf sich kreuzenden Wegen, die schmale Kreuzung ist zu, bis geräumt ist', () => {
    const x = cross(plain);
    const { accidents, feed, time: from } = untilCrash(x);
    const [a, b] = accidents.at(x.center)!.cars;
    expect(a.granted).toBe(x.center);
    expect(b.granted).toBeNull();
    expect(laneTo(b.route[b.leg]!)).toBe(x.center);
    expect(opposite(laneDir(b.route[b.leg]!))).not.toBe(movementAt(a, x.center).from);
    const before = [a.pos, b.pos];
    let time = from;
    const passed = new Set<number>();
    while (accidents.at(x.center)) {
      expect([a.pos, b.pos]).toEqual(before);
      feed();
      x.traffic.step(DT, time);
      accidents.step(DT, time, () => false);
      assertNoOverlap(x.traffic);
      if (time > from + 3) {
        for (const c of x.traffic.cars) if (laneFrom(c.route[c.leg]!) === x.center && c.granted === x.center) passed.add(c.id);
      }
      time += DT;
    }
    expect(time - from).toBeCloseTo(ACCIDENT_S, 0);
    expect([...passed]).toEqual([]);
    for (let i = 0; i < 30 / DT; i++) x.traffic.step(DT, time + i * DT);
    expect(x.traffic.cars).not.toContain(a);
    expect(x.traffic.cars).not.toContain(b);
  });

  test('auf Hauptstrassen geht es auf der anderen Spur weiter', () => {
    const x = cross(plain);
    widenAll(x.net);
    const { accidents, feed, time: from } = untilCrash(x);
    const cars = accidents.at(x.center)!.cars as readonly unknown[];
    let passed = 0;
    for (let t = from; accidents.at(x.center); t += DT) {
      feed();
      for (const c of x.traffic.step(DT, t)) if (!cars.includes(c)) passed++;
      accidents.step(DT, t, () => false);
      assertNoOverlap(x.traffic);
    }
    expect(passed).toBeGreaterThan(5);
  });

  test('die Polizei räumt etwa dreimal so schnell', () => {
    const x = cross(plain);
    const { accidents, time } = untilCrash(x);
    let t = time;
    while (accidents.at(x.center)) {
      x.traffic.step(DT, t);
      accidents.step(DT, t, () => true);
      t += DT;
    }
    expect(t - time).toBeCloseTo(ACCIDENT_S / POLICE_CLEARS, 0);
  });
});

describe('Stufen', () => {
  const crashes = (game: Game, seconds: number) => {
    const seen = new Set<unknown>();
    playCalm(game, seconds, () => game.accidents.active.forEach((a) => seen.add(a)));
    return seen.size;
  };

  test('Unfälle gibt es nur in der Rushhour', () => {
    expect(crashes(new Game(3), 420)).toBe(0);
    expect(crashes(new Game(3, 'rushhour'), 420)).toBeGreaterThan(0);
  });

  test('gleicher Startwert, gleiche Rushhour', () => {
    const [a, b] = [new Game(5, 'rushhour'), new Game(5, 'rushhour')];
    for (const g of [a, b]) play(g, 300);
    expect(a.score).toBe(b.score);
    expect([...a.accidents.active.keys()]).toEqual([...b.accidents.active.keys()]);
  });
});

test('wildes Umbauen, Unfälle und Streifen zusammen: nichts überlappt, und jeder Stau löst sich auf', () => {
  let crashes = 0;
  for (let seed = 0; seed < 12; seed++) {
    const rng = createRng(seed + 500);
    const g = new Game(seed, 'rushhour');
    const seen = new Set<unknown>();
    playCalm(g, 480, () => {
      g.accidents.active.forEach((a) => seen.add(a));
      if (Math.round(g.time / DT) % 30 === 0) assertNoOverlap(g.traffic);
      if (Math.round(g.time / DT) % 90 !== 0 || g.status !== 'running') return;
      Object.assign(g.inventory, { widen: 1, oneWay: 1, roundabout: 1, signal: 1 });
      const nodes = junctionsOf(g);
      const n = rng.pick(nodes);
      const lane = laneOf(n, rng.pick(g.net.streetArms(n)));
      const act = rng.int(0, 4);
      if (act === 0) g.toggleWide(lane);
      else if (act === 1) g.cycleOneWay(lane);
      else if (act === 2) g.setControl(n, { kind: 'roundabout' });
      else if (act === 3) g.setControl(n, { kind: 'rightOfWay', stops: [] });
      else g.sendPatrol(nodes.find((k) => g.accidents.at(k)) ?? n);
    });
    crashes += seen.size;
    for (let i = 0; i < 600 / DT && g.traffic.cars.length > 0; i++) {
      g.traffic.step(DT, g.time + i * DT);
      g.accidents.step(DT, g.time + i * DT, () => false);
    }
    expect(g.traffic.cars).toHaveLength(0);
  }
  expect(crashes).toBeGreaterThan(10);
}, 60_000);
