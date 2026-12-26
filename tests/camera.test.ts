import { expect, test } from 'vitest';
import { cityFrame, clampCamera, edgeMarker, fitCamera, frameOf, keepVisible, SHALLOW, STEEP, tiltFor, toScreen, toWorld, zoomAt } from '../src/render/camera';
import { Game } from '../src/sim/game';
import { nodeAt } from '../src/sim/network';
import { playCalm } from './helpers/play';

const frames = [frameOf({ x0: 0, y0: 0, x1: 31, y1: 19 }, SHALLOW), frameOf({ x0: 8, y0: 5, x1: 23, y1: 14 }, STEEP)];

test.each([
  [320, 568],
  [844, 390],
  [1920, 1080],
])('Kamera hin und zurück bei %i×%i', (w, h) => {
  for (const [frame, corners] of [
    [frames[0]!, [[0, 0], [32, 0], [0, 20], [32, 20], [12.3, 7.9]]],
    [frames[1]!, [[8, 5], [24, 5], [8, 15], [24, 15]]],
  ] as const) {
    const cam = fitCamera(w, h, frame);
    for (const [x, y] of corners) {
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

test('die Stadt liegt schräg: nach rechts unten und links unten geht es gleich weit hinab', () => {
  const cam = { scale: 40, ox: 0, oy: 0, tilt: SHALLOW };
  const [o, east, south] = [toScreen(cam, 5, 5), toScreen(cam, 6, 5), toScreen(cam, 5, 6)];
  expect(east.x).toBeGreaterThan(o.x);
  expect(south.x).toBeLessThan(o.x);
  expect(east.y).toBeGreaterThan(o.y);
  expect(south.y).toBeCloseTo(east.y, 6);
  // Ein Feld entlang einer Strasse ist genau `scale` Pixel lang.
  expect(Math.hypot(east.x - o.x, east.y - o.y)).toBeCloseTo(40, 1);
});

test('im Hochformat ist der Blick steiler, die Stadt wird grösser und die Häuser flacher', () => {
  expect(tiltFor(1280, 800)).toBe(SHALLOW);
  expect(tiltFor(667, 375)).toBe(SHALLOW);
  expect(tiltFor(375, 667)).toBe(STEEP);
  const g = new Game(3);
  playCalm(g, 400);
  const scale = (tilt: typeof STEEP) => fitCamera(375, 667, cityFrame(g.net, tilt), { top: 112, bottom: 124 }).scale;
  expect(scale(STEEP) / scale(SHALLOW)).toBeGreaterThan(1.1);
  expect(STEEP.rise).toBeLessThan(SHALLOW.rise);
  for (const { x, y } of [STEEP, SHALLOW]) expect(Math.hypot(x, y)).toBeCloseTo(1, 6);
});

test('ein Tipp auf die Feldmitte trifft das Feld', () => {
  const cam = fitCamera(320, 568, frames[0]!);
  const s = toScreen(cam, 17.5, 4.5);
  const w = toWorld(cam, s.x, s.y);
  expect(nodeAt(Math.floor(w.x), Math.floor(w.y))).toBe(nodeAt(17, 4));
});

test('der Ausschnitt umfasst jedes Haus samt Dach und nutzt den Platz', () => {
  const g = new Game(3);
  playCalm(g, 400);
  const frame = cityFrame(g.net, SHALLOW);
  const cam = { scale: 1, ox: 0, oy: 0, tilt: SHALLOW };
  let [left, right] = [Infinity, -Infinity];
  for (let n = 0; n < 640; n++) {
    if (!g.net.isStreet(n) && !g.net.isBuilding(n)) continue;
    const [x, y] = [n % 32, Math.floor(n / 32)];
    const [west, east, north, south] = [toScreen(cam, x, y + 1), toScreen(cam, x + 1, y), toScreen(cam, x, y), toScreen(cam, x + 1, y + 1)];
    expect(west.x).toBeGreaterThanOrEqual(frame.x0);
    expect(east.x).toBeLessThanOrEqual(frame.x1);
    expect(north.y - 0.6).toBeGreaterThanOrEqual(frame.y0);
    expect(south.y).toBeLessThanOrEqual(frame.y1);
    [left, right] = [Math.min(left, west.x), Math.max(right, east.x)];
  }
  expect(frame.x1 - frame.x0 - (right - left)).toBeLessThan(2);
});

test('am Anfang ist der Ausschnitt nicht zu eng', () => {
  const frame = cityFrame(new Game(3).net, SHALLOW);
  expect(frame.x1 - frame.x0).toBeGreaterThanOrEqual(12);
  expect(frame.y1 - frame.y0).toBeGreaterThanOrEqual(6);
});

test('keepVisible schiebt nur, wenn der Punkt verdeckt wäre, und behält den Massstab', () => {
  const cam = fitCamera(320, 568, frames[0]!);
  const low = { x: 10, y: 19 };
  const moved = keepVisible(cam, low, 80, 200);
  expect(moved.scale).toBe(cam.scale);
  expect(toScreen(moved, low.x, low.y).y).toBeCloseTo(200, 6);
  const high = toWorld(cam, 100, 120);
  expect(keepVisible(cam, high, 80, 200)).toEqual(cam);
});

test('Zoom hält den Punkt unter dem Zeiger fest und bleibt in den Grenzen', () => {
  const cam = fitCamera(800, 600, frames[0]!);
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
  const frame = frames[0]!;
  const far = clampCamera({ scale: 60, ox: 9999, oy: -99999, tilt: SHALLOW }, 800, 600, frame, insets);
  expect(toScreen(far, 0, 20).x).toBeCloseTo(8, 6);
  expect(toScreen(far, 32, 20).y).toBeCloseTo(600 - 90 - 8, 6);
  const fitted = fitCamera(800, 600, frame, insets);
  const back = clampCamera({ ...fitted, ox: 500, oy: 500 }, 800, 600, frame, insets);
  expect(back.ox).toBeCloseTo(fitted.ox, 6);
  expect(back.oy).toBeCloseTo(fitted.oy, 6);
});

test('Randpfeil nur für Ziele ausserhalb des Bildes', () => {
  const view = { w: 800, h: 600, insets: { top: 70, bottom: 90 } };
  const cam = { scale: 60, ox: 400, oy: 0, tilt: SHALLOW };
  expect(edgeMarker(cam, { x: 5, y: 5 }, view)).toBeNull();
  const right = edgeMarker(cam, { x: 14, y: 1 }, view)!;
  expect(right.x).toBeLessThan(800);
  expect(right.x).toBeGreaterThan(740);
  expect(Math.abs(right.angle)).toBeLessThan(0.3);
  const up = edgeMarker({ ...cam, oy: -600 }, { x: 3, y: 3 }, view)!;
  expect(up.y).toBeGreaterThan(70);
  expect(up.y).toBeLessThan(130);
  expect(up.angle).toBeLessThan(0);
});
