import { expect, test } from 'vitest';
import { fitCamera, toScreen, toWorld } from '../src/render/camera';
import { nodeAt } from '../src/sim/network';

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
