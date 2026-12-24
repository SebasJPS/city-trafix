// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadHighscore, saveHighscore } from '../src/ui/highscore';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test('speichert nur höhere Werte', () => {
  expect(loadHighscore()).toBe(0);
  saveHighscore(12);
  saveHighscore(7);
  expect(loadHighscore()).toBe(12);
});

test.each(['abc', '-5', 'NaN', '', '1e999', '3.5'])('ungültiger Wert %j ergibt 0', (value) => {
  saveHighscore(1);
  localStorage.setItem(Object.keys(localStorage)[0]!, value);
  expect(loadHighscore()).toBe(0);
});

test('gesperrter Speicher stört nicht', () => {
  const deny = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  vi.stubGlobal('localStorage', { getItem: deny, setItem: deny });
  expect(loadHighscore()).toBe(0);
  expect(() => saveHighscore(5)).not.toThrow();
});

test('gar kein Speicher stört nicht', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(loadHighscore()).toBe(0);
  expect(() => saveHighscore(5)).not.toThrow();
});
