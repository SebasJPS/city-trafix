import { describe, expect, test } from 'vitest';
import { plantsAt } from '../src/render/scenery';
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

describe('Bepflanzung', () => {
  const cells = Array.from({ length: 1600 }, (_, i) => [(i % 40) - 4, Math.floor(i / 40) - 8] as const);

  test('jedes Feld sieht immer gleich aus', () => {
    for (const [x, y] of cells) expect(plantsAt(x, y, true)).toEqual(plantsAt(x, y, true));
  });

  test('nichts ragt auf die Strasse im Nachbarfeld', () => {
    for (const [x, y] of cells) {
      for (const p of plantsAt(x, y, true)) {
        expect(p.x - p.r).toBeGreaterThanOrEqual(x);
        expect(p.x + p.r).toBeLessThanOrEqual(x + 1);
        expect(p.y - p.r * 1.3).toBeGreaterThanOrEqual(y);
        expect(p.y + p.r).toBeLessThanOrEqual(y + 1);
      }
    }
  });

  test('Teiche gibt es nur auf offenem Land', () => {
    const kinds = (open: boolean) => new Set(cells.flatMap(([x, y]) => plantsAt(x, y, open).map((p) => p.kind)));
    expect(kinds(true)).toEqual(new Set(['tree', 'flower', 'pond']));
    expect(kinds(false)).toEqual(new Set(['tree', 'flower']));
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
