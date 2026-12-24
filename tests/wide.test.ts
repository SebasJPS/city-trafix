import { describe, expect, test } from 'vitest';
import { carPose } from '../src/render/pose';
import { BRAKE, CAR_LEN, CAR_SPEED, DT, WIDE_SPEED } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { conflicts, defaultControl, mayEnter } from '../src/sim/junctions';
import { DIRS, laneBetween, laneDir, laneOf, laneTo, neighbor, Network, nodeAt, reverse } from '../src/sim/network';
import { createRng } from '../src/sim/rng';
import { type Car, Traffic } from '../src/sim/traffic';
import type { Control, Dir, Movement, Track } from '../src/sim/types';
import { autoPlay } from './helpers/autoPlayer';
import { building, street } from './helpers/nets';
import { playCalm } from './helpers/play';
import { assertNoOverlap, cross, feeder, spawn, widenAll } from './helpers/traffic';

const NAMES = 'NOSW';
const m = (s: string, fromTrack: Track = 0, toTrack: Track = 0): Movement => ({
  from: NAMES.indexOf(s[0]!) as Dir,
  to: NAMES.indexOf(s[1]!) as Dir,
  fromTrack,
  toTrack,
});
const signal: Control = { kind: 'signal', green: [5, 5], since: 0 };

describe('Netz', () => {
  test('Breite gilt für beide Richtungen, überlebt den Klon und verschwindet mit der Strasse', () => {
    const net = new Network();
    street(net, [2, 5], [6, 5]);
    const l = laneBetween(nodeAt(3, 5), nodeAt(4, 5));
    net.setWide(l, true);
    expect([net.isWide(l), net.isWide(reverse(l))]).toEqual([true, true]);
    expect(net.clone().isWide(l)).toBe(true);
    net.removeStreet(nodeAt(3, 5), nodeAt(4, 5));
    net.addStreet(nodeAt(3, 5), nodeAt(4, 5));
    expect(net.isWide(l)).toBe(false);
  });

  test('wo breit auf schmal trifft, regelt eine Engstelle den Verkehr', () => {
    const net = new Network();
    street(net, [2, 5], [6, 5]);
    expect(net.isGated(nodeAt(4, 5))).toBe(false);
    net.setWide(laneBetween(nodeAt(3, 5), nodeAt(4, 5)), true);
    expect(net.isGated(nodeAt(4, 5))).toBe(true);
    expect(net.isJunction(nodeAt(4, 5))).toBe(false);
  });

  test('zwei breite Querstrassen direkt nebeneinander sind zu eng', () => {
    const net = new Network();
    street(net, [4, 2], [4, 8]);
    street(net, [5, 2], [5, 8]);
    street(net, [3, 5], [6, 5]);
    expect(net.isCramped()).toBe(false);
    for (let y = 2; y < 8; y++) net.setWide(laneBetween(nodeAt(4, y), nodeAt(4, y + 1)), true);
    expect(net.isCramped()).toBe(false);
    for (let y = 2; y < 8; y++) net.setWide(laneBetween(nodeAt(5, y), nodeAt(5, y + 1)), true);
    expect(net.isCramped()).toBe(true);
  });
});

describe('Kreuzung mit zwei Spuren', () => {
  test('nebeneinander geradeaus geht, Kreuzen der Nachbarspur nicht', () => {
    expect(conflicts(signal, m('NS', 0, 0), m('NS', 1, 1))).toBe(false);
    expect(conflicts(signal, m('NO', 1, 1), m('NS', 0, 0))).toBe(false); // links aus der linken Spur
    expect(conflicts(signal, m('NO', 0, 0), m('NS', 1, 1))).toBe(true); // links aus der rechten Spur
    expect(conflicts(signal, m('NW', 0, 0), m('NS', 1, 1))).toBe(false);
    expect(conflicts(signal, m('NS', 0, 0), m('NS', 1, 0))).toBe(true); // gleiche Zielspur
  });

  test('rechts vor links lässt zwei nebeneinander in gleicher Richtung fahren', () => {
    const plain: Control = { kind: 'rightOfWay', stops: [] };
    const me = { movement: m('NS', 1, 1), waitedS: 1, stoppedS: 1 };
    expect(mayEnter(plain, me, [], [m('NS', 0, 0)], 0)).toBe(true);
    expect(mayEnter(plain, me, [], [m('NW', 0, 0)], 0)).toBe(false);
  });

  test('rechts vor links lässt auf Hauptstrassen alle gleichzeitig fahren, die sich nicht kreuzen', () => {
    const plain: Control = { kind: 'rightOfWay', stops: [] };
    const enters = (a: Movement, b: Movement) => mayEnter(plain, { movement: a, waitedS: 1, stoppedS: 1 }, [], [b], 0);
    const wide = (s: string): Movement => ({ ...m(s), wide: true });
    expect(enters(wide('NS'), wide('SN'))).toBe(true);
    expect(enters(m('NS'), m('SN'))).toBe(false);
    expect(enters(wide('NS'), m('SN'))).toBe(false);
    expect(enters(wide('NS'), wide('OW'))).toBe(false);
  });

  test('gleich lange Wartende auf zwei Spuren sperren sich nicht gegenseitig', () => {
    const plain: Control = { kind: 'rightOfWay', stops: [] };
    const all = ['NS', 'OW', 'SN', 'WO'].flatMap((s) =>
      ([0, 1] as const).map((t) => ({ movement: m(s, t, t), waitedS: 4, stoppedS: 4 })),
    );
    const free = all.filter((me) => mayEnter(plain, me, all.filter((o) => o !== me), [], 0));
    expect(free.length).toBeGreaterThan(0);
  });
});

/** Angekommene Autos in `seconds` bei dauernd vollem Zufluss. */
function throughput(control: Control, wide: boolean, seconds = 240): number {
  const x = cross(control);
  if (wide) widenAll(x.net);
  const feed = feeder(x);
  let done = 0;
  for (let i = 0; i < seconds / DT; i++) {
    feed();
    done += x.traffic.step(DT, i * DT).length;
    assertNoOverlap(x.traffic);
  }
  return done;
}

describe('Verkehr auf Hauptstrassen', () => {
  test('Linksabbieger stehen links, Rechtsabbieger rechts', () => {
    const x = cross({ kind: 'signal', green: [2, 12], since: 0 });
    widenAll(x.net);
    const feed = feeder(x);
    const seen = new Set<string>();
    for (let i = 0; i < 200 / DT; i++) {
      feed();
      x.traffic.step(DT, i * DT);
      for (const c of x.traffic.cars) {
        const [into, out] = [c.route[c.leg]!, c.route[c.leg + 1]];
        if (laneTo(into) !== x.center || out === undefined) continue;
        const turn = (laneDir(out) - laneDir(into) + 4) % 4;
        seen.add(`${turn === 1 ? 'rechts' : turn === 3 ? 'links' : 'gerade'} ${c.track}`);
      }
    }
    expect(seen).toContain('links 1');
    expect(seen).toContain('rechts 0');
    expect(seen).not.toContain('links 0');
    expect(seen).not.toContain('rechts 1');
    expect(seen).toContain('gerade 0');
    expect(seen).toContain('gerade 1');
  });

  test.each<[string, Control]>([
    ['Ampel', signal],
    ['Vorfahrt', { kind: 'priority', main: [0, 2] }],
    ['rechts vor links', { kind: 'rightOfWay', stops: [] }],
    ['Kreisel', { kind: 'roundabout' }],
  ])('%s bleibt kollisionsfrei und wird höchstens wenig langsamer', (_name, control) => {
    const [narrow, wide] = [throughput(control, false), throughput(control, true)];
    expect(wide).toBeGreaterThanOrEqual(narrow * 0.9);
  });

  test('auch ohne Regeln schafft eine breite Kreuzung deutlich mehr', () => {
    const plain: Control = { kind: 'rightOfWay', stops: [] };
    expect(throughput(plain, true)).toBeGreaterThan(1.3 * throughput(plain, false));
  });

  test('auf Hauptstrassen fährt man schneller und bremst vor schmalen Strassen sanft ab', () => {
    const net = new Network();
    street(net, [2, 5], [22, 5]);
    const [home, dest] = [building(net, [1, 5], [2, 5]), building(net, [23, 5], [22, 5])];
    for (let x = 2; x < 12; x++) net.setWide(laneBetween(nodeAt(x, 5), nodeAt(x + 1, 5)), true);
    const traffic = new Traffic(net, (n) => defaultControl(net, n));
    spawn(net, traffic, home, dest);
    const car = traffic.cars[0]!;
    const top = { wide: 0, narrow: 0 };
    let before = 0;
    for (let i = 0; i < 20 / DT && traffic.cars.length > 0; i++) {
      traffic.step(DT, i * DT);
      expect(before - car.speed).toBeLessThanOrEqual(BRAKE * DT + 1e-9);
      before = car.speed;
      if (car.leg > 13) top.narrow = Math.max(top.narrow, car.speed);
      else top.wide = Math.max(top.wide, car.speed);
    }
    expect(top.wide).toBeCloseTo(WIDE_SPEED);
    expect(top.narrow).toBeCloseTo(CAR_SPEED);
  });

  test('rückt die Haltelinie zurück, blockiert ein Heck die Kreuzung dahinter nicht für immer', () => {
    const net = new Network();
    street(net, [2, 5], [10, 5]);
    street(net, [5, 2], [5, 8]);
    street(net, [6, 2], [6, 8]);
    const [west, east] = [building(net, [1, 5], [2, 5]), building(net, [11, 5], [10, 5])];
    const [north, south] = [building(net, [5, 1], [5, 2]), building(net, [5, 9], [5, 8])];
    let closed = true;
    const red: Control = { kind: 'signal', green: [1e9, 1], since: 0 };
    const traffic = new Traffic(net, (n) => (n === nodeAt(6, 5) && closed ? red : defaultControl(net, n)));
    let time = 0;
    const run = (seconds: number, each = () => {}) => {
      for (let i = 0; i < seconds / DT; i++) {
        each();
        traffic.step(DT, (time += DT));
      }
    };
    run(20, () => void (traffic.cars.length < 2 && spawn(net, traffic, west, east)));
    expect(traffic.cars.map((c) => laneTo(c.route[c.leg]!))).toEqual([nodeAt(6, 5), nodeAt(6, 5)]);
    // Beide passen auf das Feld, bis die breite Querstrasse die Haltelinie verschiebt.
    const [first, second] = traffic.cars as [Car, Car];
    for (let y = 2; y < 8; y++) net.setWide(laneBetween(nodeAt(6, y), nodeAt(6, y + 1)), true);
    first.pos = 0.58;
    Object.assign(second, { pos: 0.28, granted: nodeAt(5, 5), grantedBy: defaultControl(net, nodeAt(5, 5)) });
    spawn(net, traffic, north, south);
    run(30);
    expect(traffic.cars.map((c) => c.id)).toEqual([first.id, second.id]);
    closed = false;
    run(30);
    expect(traffic.cars).toHaveLength(0);
  });

  test('eine Ampel schafft mit zwei Spuren deutlich mehr', () => {
    // Lange Rotphase, kurze Grünphase: es zählt, wie schnell sich die Kolonne auflöst.
    const control: Control = { kind: 'signal', green: [4, 12], since: 0 };
    const run = (wide: boolean) => {
      const net = new Network();
      street(net, [10, 2], [10, 18]);
      street(net, [2, 10], [18, 10]);
      const from = [building(net, [9, 3], [10, 3]), building(net, [11, 5], [10, 5]), building(net, [9, 7], [10, 7])];
      const to = [building(net, [9, 13], [10, 13]), building(net, [11, 15], [10, 15]), building(net, [9, 17], [10, 17])];
      if (wide) widenAll(net);
      const center = nodeAt(10, 10);
      const traffic = new Traffic(net, (n) => (n === center ? control : defaultControl(net, n)));
      let done = 0;
      for (let i = 0; i < 300 / DT; i++) {
        from.forEach((home, k) => {
          if (traffic.carsOnLane(laneOf(home, net.drivewayArms(home)[0]!)).length === 0) spawn(net, traffic, home, to[k]!);
        });
        done += traffic.step(DT, i * DT).length;
        assertNoOverlap(traffic);
      }
      return done;
    };
    expect(run(true)).toBeGreaterThan(1.4 * run(false));
  });

  test('Autos auf breiten Kurven springen nicht und kommen sich nicht zu nahe', () => {
    const x = cross(signal);
    widenAll(x.net);
    const feed = feeder(x);
    const last = new Map<number, { x: number; y: number }>();
    for (let i = 0; i < 120 / DT; i++) {
      feed();
      x.traffic.step(DT, i * DT);
      const poses = x.traffic.cars.map((c) => ({ id: c.id, ...carPose(x.net, c) }));
      for (const p of poses) {
        const before = last.get(p.id);
        if (before) expect(Math.hypot(p.x - before.x, p.y - before.y)).toBeLessThan(0.14);
        last.set(p.id, p);
        for (const q of poses) if (q.id > p.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(0.12);
      }
    }
  });
});

describe('Ausbau im Spiel', () => {
  const narrowSection = (g: Game) => {
    for (let n = 0; n < 640; n++) {
      for (const d of g.net.streetArms(n)) {
        const seg = g.net.segment(laneOf(n, d));
        if (seg.every((l) => !g.net.isWide(l))) return seg;
      }
    }
    throw new Error('keine schmale Strasse');
  };

  test('die Stadt beginnt mit einem breiten Ring und bekommt breite und schmale Strassen dazu', () => {
    const g = new Game(1);
    expect(g.net.isWide(laneBetween(nodeAt(14, 8), nodeAt(15, 8)))).toBe(true);
    let [wide, narrow] = [0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const city = new Game(seed);
      playCalm(city, 420);
      for (let n = 0; n < 640; n++) {
        for (const d of city.net.streetArms(n)) city.net.isWide(laneOf(n, d)) ? wide++ : narrow++;
      }
      expect(city.net.isCramped()).toBe(false);
    }
    expect(narrow).toBeGreaterThan(wide);
    expect(wide).toBeGreaterThan(4 * 2 * 16 * 1.3); // mehr als die vier Startringe
  });

  test('verbreitert den ganzen Abschnitt, kostet ein Stück und lässt sich zurücknehmen', () => {
    const g = new Game(1);
    playCalm(g, 200);
    g.inventory.widen = 1;
    const seg = narrowSection(g);
    expect(g.toggleWide(seg[0]!)).toEqual({ ok: true });
    expect(seg.every((l) => g.net.isWide(l))).toBe(true);
    expect(g.inventory.widen).toBe(0);
    expect(g.toggleWide(narrowSection(g)[0]!)).toEqual({ ok: false, reason: 'noStock' });
    expect(g.toggleWide(seg[0]!)).toEqual({ ok: true });
    expect(seg.some((l) => g.net.isWide(l))).toBe(false);
    expect(g.inventory.widen).toBe(1);
  });

  test('breite Strassen der Stadt lassen sich nicht zurückbauen', () => {
    const g = new Game(1);
    g.inventory.widen = 1;
    const l = laneBetween(nodeAt(14, 8), nodeAt(15, 8));
    expect(g.toggleWide(l)).toEqual({ ok: false, reason: 'alreadyWide' });
    expect(g.inventory.widen).toBe(1);
  });

  test('wildes Ausbauen führt weder zu Überlappung noch zu Dauerstau', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = new Game(seed);
      const rng = createRng(seed);
      let next = 5;
      while (g.status !== 'over' && g.time < 600) {
        autoPlay(g);
        if (g.time >= next && g.status === 'running') {
          next += 3;
          Object.assign(g.inventory, { widen: 3, road: 3, oneWay: 3 });
          const streets = Array.from({ length: 640 }, (_, n) => n).filter((n) => g.net.isStreet(n));
          const n = rng.pick(streets);
          const pick = rng.int(0, 3);
          const l = laneOf(n, rng.pick(g.net.streetArms(n)));
          const other = neighbor(n, rng.pick(DIRS));
          if (pick <= 1) g.toggleWide(l);
          else if (pick === 2) g.cycleOneWay(l);
          else if (other >= 0) g.isOwnRoad(n, other) ? g.removeRoad(n, other) : g.addRoad(n, other);
          expect(g.net.isCramped()).toBe(false);
        }
        g.step();
        if (Math.round(g.time / DT) % 10 === 0) assertNoOverlap(g.traffic);
      }
      for (let i = 0; i < 600 / DT && g.traffic.cars.length > 0; i++) g.traffic.step(DT, g.time + i * DT);
      expect([seed, g.traffic.cars.length]).toEqual([seed, 0]);
    }
  });
});

test('Autolänge passt zwischen Rand und Haltelinie', () => {
  const net = new Network();
  street(net, [4, 5], [8, 5]);
  street(net, [6, 3], [6, 7]);
  widenAll(net);
  const l = laneBetween(nodeAt(5, 5), nodeAt(6, 5));
  expect(1 - net.reach(laneTo(l), 3)).toBeGreaterThan(CAR_LEN);
});
