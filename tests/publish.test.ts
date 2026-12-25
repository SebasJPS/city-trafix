import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { boardAddress, choosePrivacy } from '../scripts/publish';

const URL = 'https://liste.example.ch/api/leaderboard.php';

describe('Adresse der gemeinsamen Bestenliste auf GitHub Pages', () => {
  test('ohne Angabe gibt es keine', () => {
    expect(boardAddress(undefined)).toBeNull();
    expect(boardAddress('  ')).toBeNull();
  });

  test('eine vollständige Adresse gilt', () => {
    expect(boardAddress(` ${URL}\n`)).toBe(URL);
  });

  test.each(['liste.example.ch/api/leaderboard.php', 'http://liste.example.ch/api/leaderboard.php', 'https://liste.example.ch/', `${URL}?level=normal`])(
    'eine falsche Adresse bricht die Veröffentlichung ab: %s',
    (value) => expect(() => boardAddress(value)).toThrow(/LEADERBOARD_URL/),
  );
});

describe('Datenschutz auf der Website', () => {
  test.each([
    ['site/index.html', 'bleiben in deinem Browser.', 'gemeinsame Bestenliste'],
    ['site/en/index.html', 'stay in your browser.', 'shared leaderboard'],
  ])('%s nennt nur, was gerade gilt', (file, local, shared) => {
    const html = readFileSync(file, 'utf8');
    const without = choosePrivacy(html, false);
    expect(without).toContain(local);
    expect(without).not.toContain(shared);
    const withBoard = choosePrivacy(html, true);
    expect(withBoard).toContain(shared);
    expect(withBoard).not.toContain(local);
    expect(without + withBoard).not.toContain('<!--');
  });

  test('fehlt eine Fassung, bricht die Veröffentlichung ab', () => {
    expect(() => choosePrivacy('<p>Hallo</p>', true)).toThrow();
  });
});
