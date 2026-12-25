// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { showBoard, showGameOver, showReward, showStart, showWon } from '../src/ui/dialogs';
import type { OrderGoal } from '../src/sim/orders';
import { Hud } from '../src/ui/hud';
import { chooseLang, setLang, t } from '../src/ui/i18n';
import { JunctionPanel } from '../src/ui/junctionPanel';
import { grownUntil } from './helpers/play';

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '<div id="ui"></div>';
  root = document.querySelector('#ui')!;
});
afterEach(() => setLang('de'));

describe('Wahl der Sprache', () => {
  test.each([
    ['Deutsch im Browser', '', ['de-CH', 'en'], 'de'],
    ['Englisch im Browser', '', ['en-US', 'de'], 'en'],
    ['zuerst eine Sprache, die es nicht gibt', '', ['fr-CH', 'de-CH', 'en'], 'de'],
    ['nur andere Sprachen', '', ['fr', 'it'], 'en'],
    ['Adresse geht vor', '?lang=en', ['de'], 'en'],
    ['unbekannte Sprache in der Adresse', '?lang=xx', ['de'], 'de'],
  ] as const)('%s', (_name, search, languages, expected) => {
    expect(chooseLang(search, languages)).toBe(expected);
  });

  test('die Wahl über die Adresse gilt auch beim nächsten Mal', () => {
    chooseLang('?lang=en', ['de']);
    expect(chooseLang('', ['de'])).toBe('en');
  });
});

test('der Start führt in die andere Sprache, ohne eine Partie zu beginnen', () => {
  const onStart = vi.fn();
  showStart(root, { normal: 0, rushhour: 0 }, onStart);
  const link = root.querySelector<HTMLAnchorElement>('a[hreflang]')!;
  expect([link.getAttribute('href'), link.hreflang, link.textContent]).toEqual(['?lang=en', 'en', 'English']);
  link.addEventListener('click', (e) => e.preventDefault());
  link.click();
  expect(onStart).not.toHaveBeenCalled();
  setLang('en');
  root.innerHTML = '';
  showStart(root, { normal: 0, rushhour: 0 }, onStart);
  expect(root.querySelector('a[hreflang]')!.textContent).toBe('Deutsch');
});

test('auf Englisch bleibt nirgends ein deutscher Text stehen', async () => {
  setLang('en');
  const game = new Game(4, 'rushhour');
  const [node] = grownUntil(game, 3);
  const nothing = () => {};
  const local = [{ name: 'Mia', score: 9, week: 2, at: Date.UTC(2026, 11, 25, 12) }];
  const loaded = Promise.resolve({ online: null, local });

  new Hud(root, { pause: nothing, speed: nothing, tool: nothing, overview: nothing, board: nothing }).update(game, {
    best: 0, paused: false, speed: 1, tool: null, zoomed: true,
  });
  new JunctionPanel(root).open(game, node!, { x: 0, y: 0 });
  showStart(root, { normal: 3, rushhour: 1 }, nothing);
  const goals: OrderGoal[] = [
    { kind: 'calm', color: 'blue', limit: 3 }, { kind: 'calmAll', limit: 4 }, { kind: 'patience', limit: 5 }, { kind: 'noPatrol' }, { kind: 'noAccident' },
  ];
  for (const goal of goals) for (const state of ['done', 'failed'] as const) {
    showReward(root, { week: 2, offer: [{ signal: 1, road: 5 }, { oneWay: 2, widen: 1 }], order: { goal, bonus: { priority: 2 }, state }, nextOrder: { goal, bonus: { signal: 1 }, state: 'open' } }, nothing);
  }
  showWon(root, { stars: 2, neverFull: false, ordersDone: 6, score: 900 }, { more: nothing, stop: nothing });
  showGameOver(root, { score: 20, best: 20, isRecord: true, week: 8, stars: 2, stopped: true }, { loaded, name: '', enter: vi.fn() }, { again: nothing, change: nothing });
  showGameOver(root, { score: 20, best: 20, isRecord: true, week: 2, stars: 0, stopped: false }, { loaded, name: '', enter: vi.fn() }, { again: nothing, change: nothing });
  showBoard(root, { normal: loaded, rushhour: loaded }, 'normal', nothing);
  await new Promise((done) => setTimeout(done));

  root.querySelector('a[hreflang]')!.remove(); // «Deutsch» steht hier absichtlich
  expect(root.innerHTML).toContain('Rush hour, week');
  expect(root.innerHTML).toContain('25/12/26');
  expect(root.innerHTML).not.toMatch(/[äöüÄÖÜ]/);
  expect(root.innerHTML).not.toMatch(
    /\b(Woche|Fahrten|Bestwert|Kreuzung|Stra|Ampel|Kreisel|Vorfahrt|Stopp|Streife|Platz|Name ist|Eintragen|Datum|Rang|Tempo|Leertaste|Stufe|Alle|Rechts|Verbindung|Nord|Ost|Auftrag|Sterne|Schule|Bad|Kino|Wartende|Unfall)/,
  );
});

test('Hinweise und Ablehnungen gibt es in beiden Sprachen', () => {
  const texts = () => [...Object.values(t().reason), ...Object.values(t().hint), ...Object.values(t().toolHint)];
  const german = texts();
  setLang('en');
  const english = texts();
  expect(english).toHaveLength(german.length);
  english.forEach((text, i) => expect(text).not.toBe(german[i]));
});
