import { describe, expect, test } from 'vitest';
import { laneBetween, Network, nodeAt } from '../src/sim/network';
import { hitNear, hitTest, nearestEdge, tilesAlong } from '../src/ui/input';
import { Game } from '../src/sim/game';
import { building, street } from './helpers/nets';
import { playCalm } from './helpers/play';

const net = new Network();
street(net, [2, 5], [10, 5]);
street(net, [6, 5], [6, 9]);
building(net, [3, 4], [3, 5]);

describe('hitTest', () => {
  test('Kreuzung vor Strasse', () => {
    expect(hitTest(net, 6.5, 5.5)).toEqual({ kind: 'junction', node: nodeAt(6, 5) });
    expect(hitTest(net, 6.9, 5.6)).toEqual({ kind: 'junction', node: nodeAt(6, 5) });
  });

  test('Strasse, die getippte Seite bestimmt die Richtung', () => {
    expect(hitTest(net, 8.7, 5.7)).toEqual({ kind: 'street', lane: laneBetween(nodeAt(8, 5), nodeAt(9, 5)) });
    expect(hitTest(net, 8.7, 5.3)).toEqual({ kind: 'street', lane: laneBetween(nodeAt(9, 5), nodeAt(8, 5)) });
    expect(hitTest(net, 6.5, 7.2).kind).toBe('street');
  });

  test('Gebäude, leeres Feld, Strassenrand und ausserhalb ergeben nichts', () => {
    for (const [x, y] of [[3.5, 4.5], [20.5, 15.5], [8.5, 5.95], [-3, 2], [40, 2]] as const) {
      expect(hitTest(net, x, y)).toEqual({ kind: 'none' });
    }
  });
});

test('schnelles Ziehen überspringt keine Felder', () => {
  expect(tilesAlong({ x: 2.5, y: 2.5 }, { x: 6.5, y: 2.5 })).toEqual(
    [3, 4, 5, 6].map((x) => nodeAt(x, 2)),
  );
  expect(tilesAlong({ x: 2.5, y: 2.5 }, { x: 2.6, y: 2.6 })).toEqual([]);
});

describe('hitNear hilft dicken Fingern auf kleinen Schirmen', () => {
  const junction = { kind: 'junction', node: nodeAt(6, 5) };

  test('trifft, was am nächsten liegt', () => {
    expect(hitNear(net, 6.7, 4.6, 1.2)).toEqual(junction);
    expect(hitNear(net, 6.7, 4.6, 0)).toEqual({ kind: 'none' });
    expect(hitNear(net, 7.13, 5.5, 1.2)).toEqual(junction);
    expect(hitNear(net, 9.5, 6.3, 1.2).kind).toBe('street');
    expect(hitNear(net, 20, 15, 1.2)).toEqual({ kind: 'none' });
  });

  test('jeder Abschnitt einer gewachsenen Stadt bleibt antippbar', () => {
    for (const seed of [1, 2, 3]) {
      const g = new Game(seed);
      playCalm(g, 450);
      for (let n = 0; n < 640; n++) {
        if (!g.net.isStreet(n) || g.net.isJunction(n)) continue;
        const hit = hitNear(g.net, (n % 32) + 0.5, Math.floor(n / 32) + 0.5, 1.8);
        expect(hit.kind).toBe('street');
      }
    }
  });
});

test('nearestEdge findet das nächste passende Strassenstück', () => {
  const own = laneBetween(nodeAt(8, 5), nodeAt(9, 5));
  const accept = (a: number, b: number) => a === nodeAt(8, 5) && b === nodeAt(9, 5);
  expect(nearestEdge(net, 9, 6.4, 1.2, accept)).toBe(own);
  expect(nearestEdge(net, 9, 6.4, 0.5, accept)).toBeNull();
  expect(nearestEdge(net, 9, 5.5, 1.2, () => false)).toBeNull();
});
