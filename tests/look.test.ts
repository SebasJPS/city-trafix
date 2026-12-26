import { describe, expect, test } from 'vitest';
import { heatPaint, heatTarget } from '../src/render/heat';
import { hidesStreet, treeAt } from '../src/render/scenery';
import { waiting } from '../src/render/waiting';
import { PIN_LIMIT } from '../src/sim/config';
import { laneBetween, Network, nodeAt } from '../src/sim/network';

describe('Warteleiste', () => {
  test('ein Feld pro wartende Fahrt, die letzten zwei Plätze warnen', () => {
    expect(waiting(0, 0)).toEqual({ filled: 0, level: 'calm', secondsLeft: null });
    expect(waiting(8, 0)).toEqual({ filled: 8, level: 'calm', secondsLeft: null });
    expect(waiting(9, 0)).toEqual({ filled: 9, level: 'busy', secondsLeft: null });
    expect(waiting(PIN_LIMIT, 0)).toEqual({ filled: 10, level: 'busy', secondsLeft: null });
  });

  test('überfüllt: ganz rot mit den Sekunden bis zum Ende', () => {
    expect(waiting(11, 0)).toEqual({ filled: 10, level: 'over', secondsLeft: 30 });
    expect(waiting(14, 0.6)).toEqual({ filled: 10, level: 'over', secondsLeft: 12 });
    expect(waiting(14, 0.999)).toMatchObject({ secondsLeft: 1 });
  });

  test('wieder unter der Grenze bleibt die knappe Restzeit gelb sichtbar, bis sie sich erholt hat', () => {
    expect(waiting(6, 0.6)).toEqual({ filled: 6, level: 'busy', secondsLeft: 12 });
  });
});

describe('Bäume', () => {
  const cells = Array.from({ length: 1600 }, (_, i) => [(i % 40) - 4, Math.floor(i / 40) - 8] as const);
  const bushes = cells.map(([x, y]) => ({ x, y, bush: treeAt(x, y) }));

  test('jedes Feld sieht immer gleich aus', () => {
    for (const { x, y, bush } of bushes) expect(treeAt(x, y)).toEqual(bush);
  });

  test('es sind wenige, und keiner ragt auf die Strasse im Nachbarfeld', () => {
    const grown = bushes.filter((c) => c.bush);
    expect(grown.length).toBeGreaterThan(40);
    expect(grown.length).toBeLessThan(200);
    for (const { x, y, bush } of grown) {
      const { x: cx, y: cy, r } = bush!;
      expect([cx - r >= x, cx + r <= x + 1, cy - r >= y, cy + r <= y + 1]).toEqual([true, true, true, true]);
    }
  });
});

test('ein Baum steht nicht vor einer Strasse, die er verdecken würde', () => {
  const net = new Network();
  net.addStreet(nodeAt(4, 4), nodeAt(5, 4));
  expect(hidesStreet(net, 5, 5)).toBe(true);
  expect(hidesStreet(net, 4, 5)).toBe(true);
  expect(hidesStreet(net, 6, 4)).toBe(true);
  expect(hidesStreet(net, 4, 3)).toBe(false);
  expect(hidesStreet(net, 8, 8)).toBe(false);
});

describe('Staufarben', () => {
  const waits = (...s: number[]) => heatTarget(s.map((waitedS) => ({ waitedS })));

  test('es zählt, wer am längsten steht', () => {
    expect(waits()).toBe(0);
    expect(waits(0, 0)).toBe(0);
    expect(waits(2, 6)).toBe(waits(6));
    expect(waits(6)).toBeGreaterThan(waits(2));
    expect(waits(500)).toBe(1);
  });

  test('ein kurzer Halt färbt nichts, dann geht es von Orange nach Rot', () => {
    expect(heatPaint(waits(1))).toBeNull();
    const green = (h: number) => Number(heatPaint(h)!.match(/\d+/g)![1]);
    expect(green(0.3)).toBeGreaterThan(green(0.6));
    expect(green(0.6)).toBeGreaterThan(green(1));
  });
});

test('das Netz meldet jede sichtbare Änderung', () => {
  const net = new Network();
  const [a, b, house] = [nodeAt(3, 3), nodeAt(4, 3), nodeAt(3, 4)];
  const seen = [net.version];
  const step = (change: () => void) => {
    change();
    seen.push(net.version);
  };
  step(() => net.addStreet(a, b));
  step(() => net.setWide(laneBetween(a, b), true));
  step(() => net.addDriveway(house, a));
  step(() => net.removeStreet(a, b));
  expect(new Set(seen).size).toBe(seen.length);
});
