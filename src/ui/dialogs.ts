import type { Item, Reward } from '../sim/rewards';
import { ITEM_ICON } from './icons';
import { ITEM_NAME } from './messages';

/** Zeigt einen Dialog, der sich nach der ersten Auswahl schliesst. */
function showDialog(root: HTMLElement, html: string, onPick: (button: HTMLButtonElement) => void): void {
  const el = document.createElement('div');
  el.className = 'dialog';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="sheet" tabindex="-1">${html}</div>`;
  let picked = false;
  el.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button');
    if (!button || picked) return;
    picked = true;
    el.remove();
    onPick(button);
  });
  root.append(el);
  // Nicht der erste Knopf: die Leertaste ist auch Pause und würde ihn sonst versehentlich drücken.
  el.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true });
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

export function showGameOver(root: HTMLElement, result: GameResult, onAgain: () => void): void {
  showDialog(
    root,
    `<h2>Verkehrskollaps</h2>
    <p>An einem Ziel haben zu viele Fahrten zu lange gewartet. Du bist bis Woche ${result.week} gekommen.</p>
    <p class="final"><b>${result.score}</b> Fahrten</p>
    <p>${result.isRecord ? 'Neuer Bestwert!' : `Bestwert: ${result.best}`}</p>
    <button class="primary" data-action="again">Nochmals spielen</button>`,
    onAgain,
  );
}
