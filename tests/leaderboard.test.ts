// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { saveHighscore } from '../src/ui/highscore';
import { cleanName, type Entry, LocalLeaderboard, loadName, rankOf, saveName } from '../src/ui/leaderboard';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const entry = (name: string, score: number, at = 1000): Entry => ({ name, score, week: 3, at });

test('behält die zehn besten, die besten zuerst', async () => {
  const board = new LocalLeaderboard();
  for (let i = 1; i <= 12; i++) await board.add(entry(`P${i}`, i * 10, i));
  const list = await new LocalLeaderboard().list();
  expect(list.map((e) => e.score)).toEqual([120, 110, 100, 90, 80, 70, 60, 50, 40, 30]);
});

test('bei gleicher Punktzahl steht der ältere Eintrag weiter oben', async () => {
  const board = new LocalLeaderboard();
  await board.add(entry('alt', 50, 1));
  await board.add(entry('neu', 50, 2));
  expect((await board.list()).map((e) => e.name)).toEqual(['alt', 'neu']);
});

test('Rang einer Partie, null wenn sie nicht in die Liste kommt', () => {
  const full = Array.from({ length: 10 }, (_, i) => entry('x', 100 - i * 10));
  expect(rankOf([], 5)).toBe(1);
  expect(rankOf([], 0)).toBeNull();
  expect(rankOf(full, 100)).toBe(2);
  expect(rankOf(full, 15)).toBe(10);
  expect(rankOf(full, 10)).toBeNull();
});

test('übernimmt einen bestehenden Bestwert genau einmal', async () => {
  saveHighscore(80);
  expect(await new LocalLeaderboard().list()).toEqual([{ name: 'Bisher', score: 80, week: null, at: null }]);
  await new LocalLeaderboard().add(entry('Mia', 90));
  saveHighscore(90);
  expect((await new LocalLeaderboard().list()).map((e) => e.name)).toEqual(['Mia', 'Bisher']);
});

test('ein Bestwert aus einer Partie nach dem ersten Öffnen wird nicht doppelt geführt', async () => {
  expect(await new LocalLeaderboard().list()).toEqual([]);
  saveHighscore(90);
  expect(await new LocalLeaderboard().list()).toEqual([]);
});

test('die erste Partie nach dem Umstieg steht nicht doppelt in der Liste', async () => {
  const board = new LocalLeaderboard();
  saveHighscore(90); // wird am Spielende vor dem Eintrag gespeichert
  expect((await board.add(entry('Mia', 90))).map((e) => e.name)).toEqual(['Mia']);
});

test('beschädigte Daten werden übergangen', async () => {
  const board = new LocalLeaderboard();
  await board.add(entry('Mia', 90));
  const key = Object.keys(localStorage)[0]!;
  const good = JSON.parse(localStorage.getItem(key)!) as unknown[];
  const bad = [null, 5, {}, { name: 'A', score: '9' }, { name: 'B', score: -1, week: 1, at: 1 }, { name: '', score: 3, week: 1, at: 1 }];
  localStorage.setItem(key, JSON.stringify([...bad, ...good]));
  expect((await board.list()).map((e) => e.name)).toEqual(['Mia']);
  localStorage.setItem(key, '{kaputt');
  expect(await board.list()).toEqual([]);
});

test('gesperrter Speicher stört nicht', async () => {
  const deny = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  vi.stubGlobal('localStorage', { getItem: deny, setItem: deny });
  const board = new LocalLeaderboard();
  expect(await board.list()).toEqual([]);
  expect(await board.add(entry('Mia', 90))).toEqual([entry('Mia', 90)]);
  expect(() => saveName('Mia')).not.toThrow();
  expect(loadName()).toBe('');
});

test('Namen werden aufgeräumt, gekürzt und gemerkt', () => {
  expect(cleanName('  Mia \n  Muster ')).toBe('Mia Muster');
  expect(cleanName('   ')).toBe('');
  expect(cleanName('a\u202eb\u0000c')).toBe('abc'); // unsichtbare Zeichen
  expect(cleanName('abcdefghijklmnopqrstuvwxyz')).toBe('abcdefghijklmnop');
  expect([...cleanName('🚗'.repeat(20))]).toHaveLength(16);
  saveName('Mia');
  expect(loadName()).toBe('Mia');
});

test('jede Stufe führt ihre eigene Liste, der alte Bestwert gehört zu «Normal»', async () => {
  saveHighscore(80);
  const [normal, rush] = [new LocalLeaderboard('normal'), new LocalLeaderboard('rushhour')];
  await rush.add(entry('Ben', 40));
  expect((await normal.list()).map((e) => e.name)).toEqual(['Bisher']);
  expect((await rush.list()).map((e) => e.name)).toEqual(['Ben']);
});
