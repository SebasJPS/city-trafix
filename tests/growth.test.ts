import { describe, expect, test } from 'vitest';
import { GRID_H, GRID_W } from '../src/sim/config';
import { type Area, type Building, createStartCity, growBuilding, growStreet } from '../src/sim/growth';
import { type Network, nodeX, nodeY } from '../src/sim/network';
import { createRng } from '../src/sim/rng';
import { canReach } from '../src/sim/routing';
import type { Color, NodeId } from '../src/sim/types';

const FULL: Area = { x0: 0, y0: 0, x1: GRID_W - 1, y1: GRID_H - 1 };
const COLORS: Color[] = ['red', 'blue', 'yellow', 'green', 'purple'];
const ALL_NODES = Array.from({ length: GRID_W * GRID_H }, (_, n) => n);
const anywhere = () => true;

const snapshot = (net: Network) => ALL_NODES.map((n) => [net.streetArms(n), net.drivewayArms(n)]);
const distance = (a: NodeId, b: NodeId) =>
  Math.abs(nodeX(a) - nodeX(b)) + Math.abs(nodeY(a) - nodeY(b));

function expectConnected(net: Network, buildings: Building[]) {
  for (const h of buildings.filter((b) => b.kind === 'house')) {
    for (const d of buildings.filter((b) => b.kind === 'dest' && b.color === h.color)) {
      expect(canReach(net, h.node, d.node) && canReach(net, d.node, h.node)).toBe(true);
    }
  }
}

function grow(seed: number, streets: number, houses: number, area = FULL) {
  const rng = createRng(seed);
  const { net, buildings } = createStartCity(rng);
  let grown = 0;
  for (let i = 0; i < Math.max(streets, houses); i++) {
    if (i < streets && growStreet(net, rng, area, anywhere)) grown++;
    if (i < houses) {
      const color = COLORS[i % 5]!;
      const kind = i < 5 ? 'dest' : 'house';
      const b = growBuilding(net, buildings, rng, area, kind, color, anywhere);
      if (b) buildings.push(b);
    }
  }
  return { net, buildings, grown };
}

test('Startstadt ist verbunden', () => {
  for (let seed = 0; seed < 50; seed++) {
    const { net, buildings } = createStartCity(createRng(seed));
    expect(buildings.map((b) => `${b.color} ${b.kind}`).sort()).toEqual([
      'red dest',
      'red house',
      'red house',
    ]);
    expectConnected(net, buildings);
  }
});

test('50 Startwerte, je 15 Strassen und 30 Gebäude', () => {
  const area: Area = { x0: 2, y0: 2, x1: 29, y1: 17 };
  for (let seed = 0; seed < 50; seed++) {
    const { net, buildings } = grow(seed, 15, 30, area);
    expect(buildings.length).toBeGreaterThan(20);
    expectConnected(net, buildings);
    const junctions = ALL_NODES.filter((n) => net.isJunction(n));
    for (const j of junctions) {
      expect(net.drivewayArms(j)).toEqual([]);
      for (const k of junctions) if (j !== k) expect(distance(j, k)).toBeGreaterThanOrEqual(2);
    }
    for (const n of ALL_NODES.filter((n) => net.isStreet(n) || net.isBuilding(n))) {
      expect(nodeX(n) >= 2 && nodeX(n) <= 29 && nodeY(n) >= 2 && nodeY(n) <= 17).toBe(true);
    }
    for (const b of buildings) expect(net.drivewayArms(b.node)).toHaveLength(1);
    const dests = buildings.filter((b) => b.kind === 'dest');
    for (const a of dests) {
      for (const b of dests) {
        if (a !== b && a.color === b.color) expect(distance(a.node, b.node)).toBeGreaterThanOrEqual(6);
      }
    }
  }
});

test('Stadt hat genug Kreuzungen und keine Sackgassen', () => {
  for (let seed = 0; seed < 20; seed++) {
    const rng = createRng(seed);
    const { net } = createStartCity(rng);
    let grown = 0;
    for (let i = 0; i < 100 && grown < 6; i++) if (growStreet(net, rng, FULL, anywhere)) grown++;
    expect(grown).toBe(6);
    expect(ALL_NODES.filter((n) => net.isJunction(n)).length).toBeGreaterThanOrEqual(8);
    expect(ALL_NODES.filter((n) => net.streetArms(n).length === 1)).toEqual([]);
  }
});

test('Häuser verbauen der Stadt das Wachstum nicht', () => {
  for (let seed = 0; seed < 50; seed++) {
    const rng = createRng(seed);
    const { net, buildings } = createStartCity(rng);
    for (let i = 0; i < 40; i++) {
      const b = growBuilding(net, buildings, rng, FULL, 'house', 'blue', anywhere);
      if (b) buildings.push(b);
    }
    for (let i = 0; i < 4; i++) {
      let ok = false;
      for (let k = 0; k < 20 && !ok; k++) ok = growStreet(net, rng, FULL, anywhere);
      expect(ok).toBe(true);
    }
  }
});

test('gesperrte Felder bleiben unberührt', () => {
  const rng = createRng(5);
  const { net, buildings } = createStartCity(rng);
  const old = ALL_NODES.filter((n) => net.isStreet(n));
  const locked = new Set(old.filter((_, i) => i % 2 === 0));
  const before = new Map([...locked].map((n) => [n, net.streetArms(n).length + net.drivewayArms(n).length]));
  const canTouch = (n: NodeId) => !locked.has(n);
  for (let i = 0; i < 20; i++) {
    growStreet(net, rng, FULL, canTouch);
    const b = growBuilding(net, buildings, rng, FULL, 'house', 'red', canTouch);
    if (b) buildings.push(b);
  }
  for (const [n, arms] of before) {
    expect(net.streetArms(n).length + net.drivewayArms(n).length).toBe(arms);
  }
});

describe('volle Fläche', () => {
  test('ändert nichts und meldet es', () => {
    const rng = createRng(2);
    const { net, buildings } = createStartCity(rng);
    const tiny: Area = { x0: 14, y0: 9, x1: 14, y1: 9 };
    for (let i = 0; i < 5; i++) growBuilding(net, buildings, rng, tiny, 'house', 'red', anywhere);
    const before = snapshot(net);
    expect(growStreet(net, rng, tiny, anywhere)).toBe(false);
    expect(growBuilding(net, buildings, rng, tiny, 'house', 'red', () => false)).toBeNull();
    expect(snapshot(net)).toEqual(before);
  });
});

test('gleicher Startwert ergibt gleiche Stadt', () => {
  const a = grow(11, 10, 20);
  const b = grow(11, 10, 20);
  expect(a.buildings).toEqual(b.buildings);
  expect(snapshot(a.net)).toEqual(snapshot(b.net));
});
