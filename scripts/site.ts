import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { boardAddress, choosePrivacy } from './publish.ts';

/** Legt die Startseite aus site/ zum gebauten Spiel in dist-pages/. */
const OUT = 'dist-pages';
const shared = boardAddress(process.env.LEADERBOARD_URL) !== null;

cpSync('site', OUT, { recursive: true });
cpSync('assets/icon.svg', `${OUT}/icon.svg`);
for (const page of ['index.html', 'en/index.html']) {
  writeFileSync(`${OUT}/${page}`, choosePrivacy(readFileSync(`site/${page}`, 'utf8'), shared));
}
