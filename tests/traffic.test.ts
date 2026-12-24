import { describe, expect, test } from 'vitest';
import { DT, JUNCTION_R } from '../src/sim/config';
import { defaultControl } from '../src/sim/junctions';
import { laneBetween, laneTo, Network, nodeAt, reverse } from '../src/sim/network';
import { Traffic } from '../src/sim/traffic';
import type { Control } from '../src/sim/types';
import { building, ring, street } from './helpers/nets';
import { assertNoOverlap, cross, feeder, spawn } from './helpers/traffic';

const CONTROLS: Control[] = [
  { kind: 'rightOfWay', stops: [] },
  { kind: 'rightOfWay', stops: [1, 3] },
  { kind: 'priority', main: [0, 2] },
  { kind: 'signal', green: [5, 5], since: 0 },
  { kind: 'roundabout' },
];

/** Lässt den Verkehr laufen, prüft jeden Schritt und zählt Ankünfte. */
function run(traffic: Traffic, seconds: number, each: (t: number) => void = () => {}, from = 0): number {
  let arrived = 0;
  for (let i = 0; i < seconds / DT; i++) {
    const t = from + i * DT;
    each(t);
    arrived += traffic.step(DT, t).length;
    assertNoOverlap(traffic);
  }
  return arrived;
}

test('Auto kommt an', () => {
  const net = new Network();
  street(net, [2, 2], [10, 2]);
  const a = building(net, [1, 2], [2, 2]);
  const b = building(net, [11, 2], [10, 2]);
  const traffic = new Traffic(net, (n) => defaultControl(net, n));
  expect(spawn(net, traffic, a, b)).toBe(true);
  expect(traffic.cars[0]!.route).toHaveLength(10);
  let t = 0;
  while (traffic.cars.length > 0 && t < 20) {
    traffic.step(DT, t);
    t += DT;
  }
  expect(t).toBeGreaterThan(5);
  expect(t).toBeLessThan(7);
});

test('kein Platz in der Ausfahrt: Auto startet nicht', () => {
  const x = cross(CONTROLS[0]!);
  expect(spawn(x.net, x.traffic, x.ends[0]!, x.ends[2]!)).toBe(true);
  expect(spawn(x.net, x.traffic, x.ends[0]!, x.ends[2]!)).toBe(false);
  expect(x.traffic.cars).toHaveLength(1);
});

test('Kolonne hält Abstand hinter Rot', () => {
  const x = cross({ kind: 'signal', green: [1, 1000], since: -2 });
  let left = 5;
  const arrived = run(x.traffic, 20, () => {
    if (left > 0 && spawn(x.net, x.traffic, x.ends[0]!, x.ends[2]!)) left--;
  });
  expect(arrived).toBe(0);
  expect(x.traffic.cars).toHaveLength(5);
  const first = x.traffic.cars[0]!;
  expect(laneTo(first.route[first.leg]!)).toBe(x.center);
  expect(first.pos).toBeGreaterThan(1 - JUNCTION_R - 0.05);
  expect(first.pos).toBeLessThanOrEqual(1 - JUNCTION_R + 1e-9);
  expect(first.waitedS).toBeGreaterThan(5);
});

describe('volle Kreuzung bleibt kollisionsfrei', () => {
  test.each(CONTROLS.map((c) => [JSON.stringify(c), c] as const))('%s', (_n, c) => {
    const x = cross(c);
    expect(run(x.traffic, 60, feeder(x))).toBeGreaterThanOrEqual(10);
  });
});

test('Regelwechsel mit Autos auf der Kreuzung', () => {
  const x = cross(CONTROLS[0]!);
  const feed = feeder(x);
  let k = 0;
  run(x.traffic, 60, (t) => {
    feed();
    if (t >= k * 0.7) {
      const c = CONTROLS[k++ % CONTROLS.length]!;
      x.setControl(c.kind === 'signal' ? { ...c, since: t } : c);
    }
  });
  x.setControl(CONTROLS[4]!);
  expect(run(x.traffic, 10, feed, 60)).toBeGreaterThan(3);
});

test('Kreuzung wird nicht blockiert', () => {
  const x = cross({ kind: 'priority', main: [1, 3] });
  // Zweite Kreuzung bei (12,10), die für den Verkehr aus Westen immer rot zeigt.
  street(x.net, [12, 10], [12, 13]);
  const red: Control = { kind: 'signal', green: [1000, 1], since: 0 };
  const traffic = new Traffic(x.net, (n) =>
    n === nodeAt(12, 10) ? red : n === x.center ? { kind: 'priority', main: [1, 3] } : defaultControl(x.net, n),
  );
  const feed = () => {
    spawn(x.net, traffic, x.ends[3]!, x.ends[1]!);
    spawn(x.net, traffic, x.ends[0]!, x.ends[2]!);
  };
  run(traffic, 20, feed);
  const before = traffic.cars.filter((c) => c.home === x.ends[3]!);
  expect(before.length).toBeGreaterThan(5);
  expect(before.every((c) => c.granted === null)).toBe(true);
  expect(run(traffic, 20, feed, 20)).toBeGreaterThan(5);
});

test('Ampel schafft bei starkem Verkehr mehr als rechts vor links', () => {
  const arrivals = (c: Control) => {
    const x = cross(c);
    return run(x.traffic, 120, feeder(x, true));
  };
  const plain = arrivals(CONTROLS[0]!);
  const signal = arrivals(CONTROLS[3]!);
  expect(signal).toBeGreaterThanOrEqual(1.3 * plain);
});

test('keine Einbahn in Gegenrichtung', () => {
  const net = ring();
  street(net, [8, 5], [8, 9]);
  const a = building(net, [6, 4], [6, 5]);
  const b = building(net, [10, 4], [10, 5]);
  const traffic = new Traffic(net, (n) => defaultControl(net, n));
  const seg = net.segment(laneBetween(nodeAt(9, 5), nodeAt(10, 5)));
  let on = false;
  let last = new Map<number, number>();
  // Wer beim Umstellen schon Einfahrt hatte, fährt noch hinein.
  let committed = new Set<number>();
  let checked = 0;
  run(traffic, 90, (t) => {
    spawn(net, traffic, a, b);
    if (Math.floor(t / 5) % 2 === 1 !== on) {
      on = !on;
      if (on) net.setOneWay(seg.map(reverse).reverse());
      else net.clearOneWay(seg);
      traffic.rerouteAll();
      committed = new Set(traffic.cars.filter((c) => c.granted !== null).map((c) => c.id));
      last = new Map();
      return;
    }
    const now = new Map(traffic.cars.map((c) => [c.id, c.route[c.leg]!]));
    for (const [id, lane] of now) {
      const prev = last.get(id);
      if (prev === undefined || prev === lane || !net.isOpen(prev) || committed.has(id)) continue;
      expect(net.isOpen(lane)).toBe(true);
      checked++;
    }
    last = now;
  });
  expect(checked).toBeGreaterThan(50);
});

test('Auto sucht nach 12 s Warten einen anderen Weg', () => {
  // Kurzer Weg geradeaus mit Dauerrot bei (12,5), Umweg unten herum ab (8,5).
  const net = new Network();
  street(net, [5, 5], [16, 5]);
  street(net, [8, 5], [8, 7], [14, 7], [14, 5]);
  street(net, [12, 5], [12, 3]);
  const a = building(net, [4, 5], [5, 5]);
  const b = building(net, [17, 5], [16, 5]);
  const red: Control = { kind: 'signal', green: [1000, 1], since: 0 };
  const traffic = new Traffic(net, (n) => (n === nodeAt(12, 5) ? red : defaultControl(net, n)));
  const feed = () => void spawn(net, traffic, a, b);
  expect(run(traffic, 15, feed)).toBe(0);
  expect(run(traffic, 45, feed, 15)).toBeGreaterThan(0);
});

test('Kreuzungen direkt nebeneinander bleiben kollisionsfrei', () => {
  const x = cross({ kind: 'priority', main: [1, 3] });
  street(x.net, [11, 10], [11, 5], [10, 5]);
  street(x.net, [11, 10], [11, 15], [10, 15]);
  const traffic = new Traffic(x.net, (n) => defaultControl(x.net, n));
  const same = { ...x, traffic };
  expect(run(traffic, 90, feeder(same))).toBeGreaterThan(10);
});
