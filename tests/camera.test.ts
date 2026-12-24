import { expect, test } from 'vitest';
import { cityView, fitCamera, keepVisible, toScreen, toWorld } from '../src/render/camera';
import { START_AREA } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { nodeAt } from '../src/sim/network';
import { playCalm } from './helpers/play';

const areas = [
  { x0: 0, y0: 0, x1: 31, y1: 19 },
  { x0: 8, y0: 5, x1: 23, y1: 14 },
];

test.each([
  [320, 568],
  [844, 390],
  [1920, 1080],
])('Kamera hin und zurück bei %i×%i', (w, h) => {
  for (const area of areas) {
    const cam = fitCamera(w, h, area);
    for (const [x, y] of [[area.x0, area.y0], [area.x1 + 1, area.y1 + 1], [12.3, 7.9]] as const) {
      const s = toScreen(cam, x, y);
      const back = toWorld(cam, s.x, s.y);
      expect(Math.abs(back.x - x)).toBeLessThan(1e-6);
      expect(Math.abs(back.y - y)).toBeLessThan(1e-6);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(w);
      expect(s.y).toBeLessThanOrEqual(h);
    }
  }
});

test('ein Tipp auf die Feldmitte trifft das Feld', () => {
  const cam = fitCamera(320, 568, areas[0]!);
  const s = toScreen(cam, 17.5, 4.5);
  const w = toWorld(cam, s.x, s.y);
  expect(nodeAt(Math.floor(w.x), Math.floor(w.y))).toBe(nodeAt(17, 4));
});

test('Ausschnitt umfasst die gebaute Stadt mit Rand, mindestens die Startfläche', () => {
  const g = new Game(3);
  expect(cityView(g.net)).toEqual(START_AREA);
  playCalm(g, 400);
  const view = cityView(g.net);
  for (let n = 0; n < 640; n++) {
    if (!g.net.isStreet(n) && !g.net.isBuilding(n)) continue;
    expect(n % 32).toBeGreaterThanOrEqual(view.x0);
    expect(n % 32).toBeLessThanOrEqual(view.x1);
    expect(Math.floor(n / 32)).toBeGreaterThanOrEqual(view.y0);
    expect(Math.floor(n / 32)).toBeLessThanOrEqual(view.y1);
  }
});

test('keepVisible schiebt nur, wenn der Punkt verdeckt wäre, und behält den Massstab', () => {
  const cam = fitCamera(320, 568, areas[0]!);
  const low = { x: 10, y: 19 };
  const moved = keepVisible(cam, low, 80, 200);
  expect(moved.scale).toBe(cam.scale);
  expect(toScreen(moved, low.x, low.y).y).toBeCloseTo(200, 6);
  const high = toWorld(cam, 100, 120);
  expect(keepVisible(cam, high, 80, 200)).toEqual(cam);
});
