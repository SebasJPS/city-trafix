// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { loadStars, saveStars } from '../src/ui/stars';

beforeEach(() => localStorage.clear());

test('merkt sich die besten Sterne jeder Stufe', () => {
  expect([loadStars('normal'), loadStars('rushhour')]).toEqual([0, 0]);
  saveStars('normal', 2);
  saveStars('normal', 1);
  saveStars('rushhour', 3);
  expect([loadStars('normal'), loadStars('rushhour')]).toEqual([2, 3]);
});

test.each(['abc', '4', '-1', '1.5', ''])('ungültiger Wert %j ergibt 0', (value) => {
  saveStars('normal', 1);
  localStorage.setItem(Object.keys(localStorage)[0]!, value);
  expect(loadStars('normal')).toBe(0);
});
