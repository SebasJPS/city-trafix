import { describe, expect, test } from 'vitest';
import { laneBetween, laneFrom, laneTo, Network, nodeAt, reverse } from '../src/sim/network';
import { building, ring, street } from './helpers/nets';

test('Spuren kennen Anfang, Ende und Gegenrichtung', () => {
  const l = laneBetween(nodeAt(3, 3), nodeAt(4, 3));
  expect(laneFrom(l)).toBe(nodeAt(3, 3));
  expect(laneTo(l)).toBe(nodeAt(4, 3));
  expect(reverse(l)).toBe(laneBetween(nodeAt(4, 3), nodeAt(3, 3)));
});

test('T-Stück ist Kreuzung, Gerade mit Zufahrt nicht', () => {
  const net = new Network();
  street(net, [2, 2], [8, 2]);
  street(net, [4, 2], [4, 5]);
  building(net, [6, 1], [6, 2]);
  expect(net.isJunction(nodeAt(4, 2))).toBe(true);
  expect(net.isGated(nodeAt(4, 2))).toBe(true);
  expect(net.isJunction(nodeAt(6, 2))).toBe(false);
  expect(net.isGated(nodeAt(6, 2))).toBe(true);
  expect(net.isGated(nodeAt(5, 2))).toBe(false);
});

describe('Abschnitt', () => {
  test('endet an Kreuzungen', () => {
    const net = new Network();
    street(net, [2, 5], [10, 5]);
    street(net, [4, 5], [4, 8]);
    street(net, [8, 5], [8, 8]);
    const seg = net.segment(laneBetween(nodeAt(6, 5), nodeAt(7, 5)));
    expect(seg).toHaveLength(4);
    expect(laneFrom(seg[0]!)).toBe(nodeAt(4, 5));
    expect(laneTo(seg[3]!)).toBe(nodeAt(8, 5));
  });

  test('endet in einem Ring ohne Kreuzung', () => {
    expect(ring().segment(laneBetween(nodeAt(5, 5), nodeAt(6, 5)))).toHaveLength(20);
  });
});

test('Einbahn schliesst nur die Gegenrichtung', () => {
  const net = ring();
  const seg = net.segment(laneBetween(nodeAt(5, 5), nodeAt(6, 5)));
  net.setOneWay(seg);
  for (const l of seg) {
    expect(net.isOpen(l)).toBe(true);
    expect(net.isOpen(reverse(l))).toBe(false);
  }
  net.clearOneWay(seg);
  for (const l of seg) expect(net.isOpen(reverse(l))).toBe(true);
});

describe('canAddStreet lehnt ungültige Stücke ab', () => {
  const net = new Network();
  street(net, [2, 2], [8, 2]);
  building(net, [6, 1], [6, 2]);
  street(net, [31, 3], [30, 3]);
  test.each([
    ['dritter Arm an Feld mit Zufahrt', nodeAt(6, 2), nodeAt(6, 3)],
    ['Feld mit Gebäude', nodeAt(6, 1), nodeAt(7, 1)],
    ['nicht benachbart', nodeAt(3, 2), nodeAt(3, 4)],
    ['gleiches Feld', nodeAt(3, 2), nodeAt(3, 2)],
    ['ausserhalb', nodeAt(3, 0), nodeAt(3, 0) - 32],
    ['über den Rasterrand', nodeAt(31, 3), nodeAt(0, 4)],
    ['bestehende Strasse', nodeAt(3, 2), nodeAt(4, 2)],
  ])('%s', (_name, a, b) => {
    expect(net.canAddStreet(a, b)).toBe(false);
    expect(net.canAddStreet(b, a)).toBe(false);
  });

  test('gültiges Stück geht', () => {
    expect(net.canAddStreet(nodeAt(4, 2), nodeAt(4, 3))).toBe(true);
  });
});

test('Klon ist unabhängig', () => {
  const net = ring();
  const copy = net.clone();
  copy.addStreet(nodeAt(8, 5), nodeAt(8, 6));
  copy.setOneWay([laneBetween(nodeAt(5, 5), nodeAt(6, 5))]);
  expect(net.isStreet(nodeAt(8, 6))).toBe(false);
  expect(net.isOpen(laneBetween(nodeAt(6, 5), nodeAt(5, 5)))).toBe(true);
});

test('entfernte Strasse verschwindet samt Einbahn', () => {
  const net = ring();
  const l = laneBetween(nodeAt(5, 5), nodeAt(6, 5));
  net.setOneWay([l]);
  net.removeStreet(nodeAt(5, 5), nodeAt(6, 5));
  expect(net.hasLane(l)).toBe(false);
  net.addStreet(nodeAt(5, 5), nodeAt(6, 5));
  expect(net.isOpen(reverse(l))).toBe(true);
});
