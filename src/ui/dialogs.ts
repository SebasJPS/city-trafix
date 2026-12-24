import type { Item, Reward } from '../sim/rewards';
import { ITEM_ICON } from './icons';
import { cleanName, type Entry, NAME_MAX, rankOf } from './leaderboard';
import { ITEM_NAME } from './messages';

/** Zeigt einen Dialog, der sich nach der ersten Auswahl schliesst. Formulare darin schliessen ihn nicht. */
function showDialog(
  root: HTMLElement,
  html: string,
  onPick: (button: HTMLButtonElement) => void,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'dialog';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="sheet" tabindex="-1">${html}</div>`;
  let picked = false;
  el.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button:not([type="submit"])');
    if (!button || picked) return;
    picked = true;
    el.remove();
    onPick(button);
  });
  root.append(el);
  // Nicht der erste Knopf: die Leertaste ist auch Pause und würde ihn sonst versehentlich drücken.
  el.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true });
  return el;
}

export function showStart(root: HTMLElement, onStart: () => void): void {
  showDialog(
    root,
    `<h1>City Trafix</h1>
    <p>Die Stadt wächst von selbst. Du sorgst dafür, dass sie nicht im Stau erstickt.</p>
    <ul class="tips">
      <li>${ITEM_ICON.signal}<span><b>Tippe auf eine Kreuzung</b> und wähle Stopp, Vorfahrt, Ampel oder Kreisel.</span></li>
      <li>${ITEM_ICON.oneWay}<span><b>Tippe auf eine Strasse</b>, um sie zur Einbahn zu machen. Nochmals tippen dreht sie um.</span></li>
      <li>${ITEM_ICON.stop}<span><b>Behalte die Ziele im Blick.</b> Warten zu viele Fahrten zu lange, ist das Spiel vorbei.</span></li>
    </ul>
    <button class="primary" data-action="start">Los geht’s</button>`,
    onStart,
  );
}

const rewardLine = ([item, n]: [string, number]) =>
  `<span class="gain">${ITEM_ICON[item as Item]}<span>${n} ${ITEM_NAME[item as Item][n === 1 ? 0 : 1]}</span></span>`;

export function showReward(
  root: HTMLElement,
  week: number,
  offer: readonly [Reward, Reward],
  onPick: (i: 0 | 1) => void,
): void {
  const cards = offer
    .map((r, i) => `<button class="card" data-reward="${i}">${Object.entries(r).map(rewardLine).join('')}</button>`)
    .join('');
  showDialog(
    root,
    `<h2>Woche ${week} geschafft</h2><p>Was brauchst du als Nächstes?</p><div class="cards">${cards}</div>`,
    (button) => onPick(button.dataset.reward === '1' ? 1 : 0),
  );
}

export interface GameResult {
  score: number;
  best: number;
  isRecord: boolean;
  week: number;
}

export interface GameOverBoard {
  entries: readonly Entry[];
  /** Zuletzt verwendeter Name */
  name: string;
  /** Trägt die Partie ein und liefert die neue Liste. */
  enter(name: string): Promise<readonly Entry[]>;
}

export function showGameOver(
  root: HTMLElement,
  result: GameResult,
  board: GameOverBoard,
  onAgain: () => void,
): void {
  const rank = rankOf(board.entries, result.score);
  const form = `<form class="enter">
      <label for="player">Platz ${rank}! Wie heisst du?</label>
      <input id="player" name="name" maxlength="${NAME_MAX}" autocomplete="nickname" enterkeyhint="done" />
      <button type="submit">Eintragen</button>
    </form>`;
  const dialog = showDialog(
    root,
    `<h2>Verkehrskollaps</h2>
    <p>An einem Ziel haben zu viele Fahrten zu lange gewartet. Du bist bis Woche ${result.week} gekommen.</p>
    <p class="final"><b>${result.score}</b> Fahrten</p>
    <p>${result.isRecord ? 'Neuer Bestwert!' : `Bestwert: ${result.best}`}</p>
    <div data-board>${rank === null ? boardTable(board.entries) : form}</div>
    <button class="primary" data-action="again">Nochmals spielen</button>`,
    onAgain,
  );
  const input = dialog.querySelector('input');
  if (!input) return;
  input.value = board.name;
  dialog.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cleanName(input.value);
    if (name === '') {
      input.focus();
      return;
    }
    const place = dialog.querySelector('[data-board]')!;
    place.innerHTML = ''; // kein zweiter Eintrag durch doppeltes Tippen
    place.innerHTML = boardTable(await board.enter(name), rank);
  });
}

export function showBoard(root: HTMLElement, entries: readonly Entry[], onClose: () => void): void {
  showDialog(
    root,
    `<h2>Bestenliste</h2>
    ${boardTable(entries) || '<p>Noch keine Einträge. Spiel eine Partie zu Ende, um hier zu stehen.</p>'}
    <button class="primary" data-action="close">Schliessen</button>`,
    onClose,
  );
}

const DATE = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: '2-digit' });

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Tabelle mit hervorgehobenem Platz `own`, leer ohne Einträge. */
function boardTable(entries: readonly Entry[], own: number | null = null): string {
  if (entries.length === 0) return '';
  const row = (e: Entry, i: number) =>
    `<tr${i + 1 === own ? ' class="own"' : ''}>
      <td>${i + 1}</td> <td>${escape(e.name)}</td> <td>${e.score}</td> <td>${e.week ?? '–'}</td>
      <td>${e.at === null ? '–' : DATE.format(e.at)}</td>
    </tr>`;
  return `<table class="board">
    <thead><tr><th><span class="sr">Rang</span></th><th>Name</th><th>Fahrten</th><th>Woche</th><th>Datum</th></tr></thead>
    <tbody>${entries.map(row).join('')}</tbody>
  </table>`;
}
