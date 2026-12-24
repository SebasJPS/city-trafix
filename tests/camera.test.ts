import { expect, test } from 'vitest';
import { cityView, clampCamera, edgeMarker, fitCamera, keepVisible, toScreen, toWorld, zoomAt } from '../src/render/camera';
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

test('Zoom hält den Punkt unter dem Zeiger fest und bleibt in den Grenzen', () => {
  const cam = fitCamera(800, 600, areas[0]!);
  const before = toWorld(cam, 200, 150);
  const near = zoomAt(cam, { x: 200, y: 150 }, 2, cam.scale, 80);
  expect(near.scale).toBeCloseTo(cam.scale * 2, 6);
  expect(toWorld(near, 200, 150).x).toBeCloseTo(before.x, 6);
  expect(toWorld(near, 200, 150).y).toBeCloseTo(before.y, 6);
  expect(zoomAt(cam, { x: 0, y: 0 }, 1000, cam.scale, 80).scale).toBe(80);
  expect(zoomAt(near, { x: 0, y: 0 }, 0.001, cam.scale, 80).scale).toBe(cam.scale);
});

test('Verschieben endet am Stadtrand, und was ganz hineinpasst, bleibt zentriert', () => {
  const insets = { top: 70, bottom: 90 };
  const area = areas[0]!;
  const far = clampCamera({ scale: 60, ox: 9999, oy: -99999 }, 800, 600, area, insets);
  expect(toScreen(far, area.x0, 0).x).toBeCloseTo(8, 6);
  expect(toScreen(far, 0, area.y1 + 1).y).toBeCloseTo(600 - 90 - 8, 6);
  const fitted = fitCamera(800, 600, area, insets);
  const back = clampCamera({ ...fitted, ox: 500, oy: 500 }, 800, 600, area, insets);
  expect(back.ox).toBeCloseTo(fitted.ox, 6);
  expect(back.oy).toBeCloseTo(fitted.oy, 6);
});

test('Randpfeil nur für Ziele ausserhalb des Bildes', () => {
  const view = { w: 800, h: 600, insets: { top: 70, bottom: 90 } };
  const cam = { scale: 60, ox: 0, oy: 0 };
  expect(edgeMarker(cam, { x: 5, y: 5 }, view)).toBeNull();
  const right = edgeMarker(cam, { x: 30, y: 5 }, view)!;
  expect(right.x).toBeLessThan(800);
  expect(right.x).toBeGreaterThan(740);
  expect(Math.abs(right.angle)).toBeLessThan(0.3);
  const up = edgeMarker({ ...cam, oy: -600 }, { x: 6, y: 1 }, view)!;
  expect(up.y).toBeGreaterThan(70);
  expect(up.y).toBeLessThan(130);
  expect(up.angle).toBeLessThan(0);
});
