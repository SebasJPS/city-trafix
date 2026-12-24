import { expect, test } from 'vitest';
import { laneBetween, laneTo, nodeAt, reverse } from '../src/sim/network';
import { createStartCity, growBuilding, growStreet } from '../src/sim/growth';
import { createRng } from '../src/sim/rng';
import { canReach, distancesTo, driveOut, findRoute } from '../src/sim/routing';
import { building, ring, street } from './helpers/nets';

/** Ring mit Gebäuden: a oben links, b oben rechts. Oben herum 6 Spuren, unten herum mehr. */
function setup() {
  const net = ring();
  const a = building(net, [6, 4], [6, 5]);
  const b = building(net, [10, 4], [10, 5]);
  return { net, a, b };
}

test('findet kürzesten Weg', () => {
  const { net, a, b } = setup();
  const route = findRoute(net, driveOut(net, a), b)!;
  expect(route).toHaveLength(6);
  expect(route[0]).toBe(driveOut(net, a));
  expect(laneTo(route[5]!)).toBe(b);
});

test('wendet nie', () => {
  const { net, a, b } = setup();
  const away = laneBetween(nodeAt(6, 5), nodeAt(5, 5));
  const route = findRoute(net, away, b)!;
  expect(route.length).toBeGreaterThan(10);
  for (let i = 1; i < route.length; i++) expect(route[i]).not.toBe(reverse(route[i - 1]!));
  expect(findRoute(net, driveOut(net, a), a)).not.toBeNull(); // einmal um den Block
});

test('meidet Einbahn in Gegenrichtung', () => {
  const { net, a, b } = setup();
  net.setOneWay(net.segment(laneBetween(nodeAt(8, 5), nodeAt(7, 5))));
  const route = findRoute(net, driveOut(net, a), b)!;
  expect(route.length).toBeGreaterThan(10);
  expect(route.every((l) => net.isOpen(l))).toBe(true);
});

test('fährt angefangenen gesperrten Abschnitt fertig', () => {
  const net = ring();
  street(net, [7, 5], [7, 9]); // teilt den Ring, (7,5) und (7,9) sind Kreuzungen
  const b = building(net, [6, 4], [6, 5]);
  const closedLane = laneBetween(nodeAt(9, 5), nodeAt(8, 5));
  net.setOneWay(net.segment(reverse(closedLane)));
  expect(net.isOpen(closedLane)).toBe(false);
  const route = findRoute(net, closedLane, b)!;
  expect(route.slice(0, 2)).toEqual([closedLane, laneBetween(nodeAt(8, 5), nodeAt(7, 5))]);
  expect(route.slice(2).every((l) => net.isOpen(l))).toBe(true);
});

test('fährt nach einer Kreuzung nicht in einen weiteren gesperrten Abschnitt', () => {
  const net = ring();
  street(net, [7, 5], [7, 9]);
  const b = building(net, [6, 4], [6, 5]);
  const first = laneBetween(nodeAt(8, 5), nodeAt(7, 5));
  const second = laneBetween(nodeAt(7, 5), nodeAt(6, 5));
  net.setOneWay(net.segment(reverse(first)));
  net.setOneWay(net.segment(reverse(second)));
  expect(findRoute(net, first, b)).not.toContain(second);
});

test('liefert null ohne Verbindung', () => {
  const { net, a } = setup();
  street(net, [20, 10], [24, 10]);
  const far = building(net, [22, 9], [22, 10]);
  expect(findRoute(net, driveOut(net, a), far)).toBeNull();
  expect(canReach(net, a, far)).toBe(false);
});

test('weicht hohen Zusatzkosten aus', () => {
  const { net, a, b } = setup();
  const jam = laneBetween(nodeAt(8, 5), nodeAt(9, 5));
  const route = findRoute(net, driveOut(net, a), b, (l) => (l === jam ? 50 : 0))!;
  expect(route).not.toContain(jam);
  expect(canReach(net, a, b)).toBe(true);
});

test('distancesTo stimmt mit den Wegen überein, auch mit Einbahn und Stau', () => {
  const { net, buildings } = createStartCity(createRng(3));
  const area = { x0: 0, y0: 0, x1: 31, y1: 19 };
  const rng = createRng(4);
  for (let i = 0; i < 12; i++) {
    growStreet(net, rng, area, () => true);
    const b = growBuilding(net, buildings, rng, area, 'house', 'red', () => true);
    if (b) buildings.push(b);
  }
  const jam = (l: number) => (l % 7) * 0.5;
  net.setOneWay(net.segment(laneBetween(nodeAt(13, 8), nodeAt(14, 8))));
  const goal = buildings[0]!.node;
  const dist = distancesTo(net, goal, jam);
  for (const b of buildings.slice(1)) {
    const route = findRoute(net, driveOut(net, b.node), goal, jam);
    const cost = route?.slice(1).reduce((sum, l) => sum + 1 + jam(l), 0);
    expect(dist.get(b.node)).toBe(cost);
  }
  expect(dist.size).toBeGreaterThan(5);
});
