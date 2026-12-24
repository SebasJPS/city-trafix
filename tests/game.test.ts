import { describe, expect, test } from 'vitest';
import { CARS_PER_HOUSE, DT, WEEK_S } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { DIRS, laneBetween, laneOf, laneTo, neighbor, nodeAt, reverse } from '../src/sim/network';
import type { LaneId } from '../src/sim/types';
import { grownUntil, junctionsOf, play, playCalm } from './helpers/play';
import { assertNoOverlap } from './helpers/traffic';

const streetLanes = (g: Game): LaneId[] =>
  Array.from({ length: 640 }, (_, n) => n).flatMap((n) => g.net.streetArms(n).map((d) => laneOf(n, d)));

describe('Fahrten', () => {
  test('Fahrt gibt einen Punkt und das Auto kehrt heim', () => {
    const g = new Game(1);
    play(g, 40);
    expect(g.score).toBeGreaterThan(0);
    const phases = new Set<string>();
    play(g, 20, () => g.traffic.cars.forEach((c) => phases.add(c.phase)));
    expect(phases).toEqual(new Set(['toDest', 'toHome']));
  });

  test('nie mehr Autos unterwegs, als ein Haus hat', () => {
    const g = new Game(1);
    playCalm(g, 200, () => {
      for (const h of g.buildings.filter((b) => b.kind === 'house')) {
        expect(g.traffic.cars.filter((c) => c.home === h.node).length).toBeLessThanOrEqual(CARS_PER_HOUSE);
      }
    });
    expect(g.score).toBeGreaterThan(30);
  });
});

describe('Rückstand', () => {
  test('beendet das Spiel nach 30 s über dem Limit', () => {
    const g = new Game(1);
    g.destinations[0]!.pins = 100;
    play(g, 29);
    expect(g.status).toBe('running');
    play(g, 2);
    expect(g.status).toBe('over');
    const { time } = g;
    g.step();
    expect(g.time).toBe(time);
    expect(g.chooseReward(0)).toEqual({ ok: false, reason: 'notNow' });
  });

  test('Abbau lässt den Timer sinken', () => {
    const g = new Game(1);
    const d = g.destinations[0]!;
    d.overflow = 0.5;
    d.pins = 0;
    play(g, 10);
    expect(d.overflow).toBeCloseTo(0.5 - 10 / 60, 2);
  });
});

test('Woche endet mit einer Belohnung, die nur einmal zählt', () => {
  const g = new Game(1);
  while (g.status === 'running') {
    g.destinations.forEach((d) => (d.overflow = 0));
    g.step();
  }
  expect(g.status).toBe('reward');
  expect(g.time).toBeCloseTo(WEEK_S, 0);
  const { time } = g;
  g.step();
  expect(g.time).toBe(time);
  const before = { ...g.inventory };
  const reward = g.offer![1];
  expect(g.chooseReward(1)).toEqual({ ok: true });
  expect(g.chooseReward(1)).toEqual({ ok: false, reason: 'notNow' });
  for (const [item, n] of Object.entries(before)) {
    expect(g.inventory[item as keyof typeof before]).toBe(n + (reward[item as keyof typeof before] ?? 0));
  }
  expect(g.week).toBe(2);
  expect(g.status).toBe('running');
});

describe('Regeln setzen', () => {
  const setup = () => {
    const g = new Game(4);
    const [node] = grownUntil(g, 2);
    Object.assign(g.inventory, { stop: 4, priority: 2, signal: 1, roundabout: 0, oneWay: 3, road: 0 });
    return { g, node: node!, arms: g.net.streetArms(node!) };
  };

  test('Inventar', () => {
    const { g, node, arms } = setup();
    expect(g.setControl(node, { kind: 'signal', green: [5, 5], since: 0 })).toEqual({ ok: true });
    expect(g.inventory.signal).toBe(0);
    expect(g.controlAt(node)).toMatchObject({ kind: 'signal', since: g.time });
    expect(g.setControl(node, { kind: 'priority', main: [arms[0]!, arms[1]!] })).toEqual({ ok: true });
    expect(g.inventory).toMatchObject({ signal: 1, priority: 1 });
    expect(g.setControl(node, { kind: 'roundabout' })).toEqual({ ok: false, reason: 'noStock' });
    expect(g.controlAt(node).kind).toBe('priority');
    expect(g.inventory).toMatchObject({ signal: 1, priority: 1, roundabout: 0 });
    expect(g.setControl(node, { kind: 'rightOfWay', stops: [arms[0]!, arms[2]!] })).toEqual({ ok: true });
    expect(g.inventory).toMatchObject({ priority: 2, stop: 2 });
  });

  test('Grünzeit ändern ist gratis und bleibt in den Grenzen', () => {
    const { g, node } = setup();
    g.setControl(node, { kind: 'signal', green: [5, 5], since: 0 });
    expect(g.setControl(node, { kind: 'signal', green: [99, 0], since: 0 })).toEqual({ ok: true });
    expect(g.controlAt(node)).toMatchObject({ green: [12, 2] });
    expect(g.inventory.signal).toBe(0);
  });

  test('ungültige Arme und falsche Felder', () => {
    const { g, node, arms } = setup();
    const missing = DIRS.find((d) => !arms.includes(d));
    const bad = { ok: false, reason: 'badArms' };
    expect(g.setControl(node, { kind: 'priority', main: [arms[0]!, arms[0]!] })).toEqual(bad);
    if (missing !== undefined) {
      expect(g.setControl(node, { kind: 'priority', main: [arms[0]!, missing] })).toEqual(bad);
      expect(g.setControl(node, { kind: 'rightOfWay', stops: [missing] })).toEqual(bad);
    }
    expect(g.setControl(node, { kind: 'rightOfWay', stops: [arms[0]!, arms[0]!] })).toEqual(bad);
    expect(g.setControl(g.buildings[0]!.street, { kind: 'roundabout' })).toEqual({
      ok: false,
      reason: 'notJunction',
    });
    expect(g.inventory).toMatchObject({ stop: 4, priority: 2 });
  });
});

describe('Einbahnstrassen', () => {
  test('hin, zurück, keine', () => {
    const g = new Game(1);
    const l = streetLanes(g)[0]!;
    expect(g.cycleOneWay(l)).toEqual({ ok: true });
    expect(g.inventory.oneWay).toBe(2);
    expect([g.net.isOpen(l), g.net.isOpen(reverse(l))]).toEqual([true, false]);
    g.cycleOneWay(l);
    expect(g.inventory.oneWay).toBe(2);
    expect([g.net.isOpen(l), g.net.isOpen(reverse(l))]).toEqual([false, true]);
    g.cycleOneWay(l);
    expect(g.inventory.oneWay).toBe(3);
    expect([g.net.isOpen(l), g.net.isOpen(reverse(l))]).toEqual([true, true]);
  });

  test('ohne Vorrat', () => {
    const g = new Game(1);
    g.inventory.oneWay = 0;
    const l = streetLanes(g)[0]!;
    expect(g.cycleOneWay(l)).toEqual({ ok: false, reason: 'noStock' });
    expect(g.net.isOpen(reverse(l))).toBe(true);
  });

  test('unter fahrenden Autos', () => {
    const g = new Game(6);
    grownUntil(g, 4);
    g.inventory.oneWay = 50;
    let flips = 0;
    let next = g.time;
    let i = 0;
    playCalm(g, 120, () => {
      if (g.time >= next) {
        next += 3;
        const lanes = streetLanes(g);
        if (g.cycleOneWay(lanes[(i++ * 37) % lanes.length]!).ok) flips++;
        for (const c of g.traffic.cars) {
          expect(laneTo(c.route[c.route.length - 1]!)).toBe(c.phase === 'toDest' ? c.dest : c.home);
          expect(c.route.every((l) => g.net.hasLane(l))).toBe(true);
        }
      }
      assertNoOverlap(g.traffic);
    });
    expect(flips).toBeGreaterThan(15);
  });

  test('abgeschnittenes Haus: nichts ändert sich', () => {
    const g = new Game(1);
    // Sackgasse mit Haus am Ende: jede Einbahn darauf schneidet es ab.
    const street = g.buildings.find((b) => b.kind === 'house')!.street;
    const free = Array.from({ length: 640 }, (_, n) => n).find(
      (n) => g.net.isStreet(n) && DIRS.some((d) => spur(g, n, d)),
    )!;
    expect(street).toBeGreaterThan(0);
    const d = DIRS.find((dir) => spur(g, free, dir))!;
    const a = neighbor(free, d);
    const b = neighbor(a, d);
    const house = neighbor(b, d);
    g.net.addStreet(free, a);
    g.net.addStreet(a, b);
    g.net.addDriveway(house, b);
    g.buildings.push({ node: house, color: 'red', kind: 'house', street: b });
    const l = laneBetween(free, a);
    const stock = { ...g.inventory };
    expect(g.cycleOneWay(l)).toEqual({ ok: false, reason: 'unreachable' });
    expect(g.cycleOneWay(reverse(l))).toEqual({ ok: false, reason: 'unreachable' });
    expect(g.inventory).toEqual(stock);
    expect(streetLanes(g).every((x) => g.net.isOpen(x))).toBe(true);
  });
});

/** Drei freie Felder geradeaus neben einem Strassenfeld ohne Zufahrt. */
function spur(g: Game, n: number, d: 0 | 1 | 2 | 3): boolean {
  let m = n;
  if (g.net.drivewayArms(n).length > 0) return false;
  for (let i = 0; i < 3; i++) {
    m = neighbor(m, d);
    if (m < 0 || g.net.isStreet(m) || g.net.isBuilding(m)) return false;
  }
  return true;
}

describe('eigene Strassenstücke', () => {
  const setup = () => {
    const g = new Game(1);
    g.inventory.road = 3;
    const from = Array.from({ length: 640 }, (_, n) => n).find((n) => g.net.isStreet(n) && spur(g, n, 0))!;
    return { g, from, to: neighbor(from, 0) };
  };

  test('bauen und wieder entfernen', () => {
    const { g, from, to } = setup();
    expect(g.addRoad(from, to)).toEqual({ ok: true });
    expect(g.inventory.road).toBe(2);
    expect(g.net.isJunction(from)).toBe(true);
    expect(g.isOwnRoad(to, from)).toBe(true);
    g.setControl(from, { kind: 'signal', green: [5, 5], since: 0 });
    expect(g.inventory.signal).toBe(0);
    expect(g.removeRoad(to, from)).toEqual({ ok: true });
    expect(g.inventory).toMatchObject({ road: 3, signal: 1 }); // Ampel kommt zurück
    expect(g.net.isStreet(to)).toBe(false);
  });

  test('Ablehnungen', () => {
    const { g, from, to } = setup();
    expect(g.addRoad(nodeAt(0, 0), nodeAt(1, 0))).toEqual({ ok: false, reason: 'blocked' });
    expect(g.addRoad(from, g.buildings[0]!.node)).toEqual({ ok: false, reason: 'blocked' });
    const arm = neighbor(from, g.net.streetArms(from)[0]!);
    expect(g.removeRoad(from, arm)).toEqual({ ok: false, reason: 'notYours' });
    g.inventory.road = 0;
    expect(g.addRoad(from, to)).toEqual({ ok: false, reason: 'noStock' });
    expect(g.net.isStreet(to)).toBe(false);
  });

  test('nicht unter einem fahrenden Auto', () => {
    const { g } = setup();
    let seen = false;
    play(g, 60, () => {
      if (seen) return;
      for (const c of g.traffic.cars) {
        const n = laneTo(c.route[c.leg]!);
        const d = DIRS.find((x) => g.net.isStreet(n) && spur(g, n, x));
        if (d === undefined) continue;
        expect(g.addRoad(n, neighbor(n, d))).toEqual({ ok: false, reason: 'occupied' });
        seen = true;
        return;
      }
    });
    expect(seen).toBe(true);
  });
});

test('die Stadt wächst: Strassen, Häuser und Farben', () => {
  const g = new Game(3);
  const start = g.buildings.length;
  playCalm(g, WEEK_S * 5);
  expect(g.buildings.length).toBeGreaterThan(start + 15);
  expect(new Set(g.buildings.map((b) => b.color)).size).toBe(5);
  expect(junctionsOf(g).length).toBeGreaterThan(6);
  expect(g.destinations.length).toBe(g.buildings.filter((b) => b.kind === 'dest').length);
});

test('Reproduzierbarkeit', () => {
  const digest = () => {
    const g = new Game(9);
    playCalm(g, 300, () => {
      if (Math.abs(g.time - 100) < DT / 2) g.cycleOneWay(streetLanes(g)[5]!);
    });
    return JSON.stringify([g.score, g.time, g.buildings, g.destinations, g.traffic.cars, g.inventory]);
  };
  expect(digest()).toBe(digest());
});

test('Ampel verkürzt im Spiel leeres Grün und hält die gewählten Zeiten sonst ein', () => {
  const g = new Game(1);
  const node = grownUntil(g, 1)[0]!;
  g.inventory.signal = 1;
  g.setControl(node, { kind: 'signal', green: [12, 12], since: 0 });
  const start = g.controlAt(node);
  playCalm(g, 200);
  const c = g.controlAt(node);
  expect(c).toMatchObject({ kind: 'signal', green: [12, 12] });
  expect(c).not.toEqual(start);
});
