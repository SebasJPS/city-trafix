import type { Order } from '../sim/orders';
import type { Item, Reward } from '../sim/rewards';
import type { Level } from '../sim/types';
import type { Entered, Loaded } from './boards';
import { STAR_ORDERS } from '../sim/config';
import { lang, orderText, t } from './i18n';
import { CHECK_ICON, CLOSE_ICON, ITEM_ICON } from './icons';
import { cleanName, type Entry, NAME_MAX, rankOf } from './leaderboard';
import { hideToast } from './messages';
import { starRow } from './stars';

/** Zeigt einen Dialog, der sich nach der ersten Auswahl schliesst. Formulare und Reiter schliessen ihn nicht. */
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
    const button = (e.target as Element).closest<HTMLButtonElement>('button:not([type="submit"], [data-tab])');
    if (!button || picked) return;
    picked = true;
    el.remove();
    onPick(button);
  });
  hideToast(root);
  root.append(el);
  // Nicht der erste Knopf: die Leertaste ist auch Pause und würde ihn sonst versehentlich drücken.
  el.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true });
  return el;
}

/** `stars`: bisher beste Sterne jeder Stufe */
export function showStart(root: HTMLElement, stars: Record<Level, number>, onStart: (level: Level) => void): void {
  const text = t();
  const other = lang() === 'de' ? { id: 'en', name: 'English' } : { id: 'de', name: 'Deutsch' };
  const levels = (['normal', 'rushhour'] as const)
    .map((l) => `<button class="card level" data-level="${l}"><b>${text.level[l]}</b><span>${text.levelText[l]}</span>${stars[l] > 0 ? starRow(stars[l]) : ''}</button>`)
    .join('');
  showDialog(
    root,
    `<h1>City Trafix</h1>
    <p>${text.start.intro}</p>
    <ul class="tips">
      <li>${ITEM_ICON.signal}<span>${text.start.junction}</span></li>
      <li>${ITEM_ICON.oneWay}<span>${text.start.street}</span></li>
      <li>${ITEM_ICON.stop}<span>${text.start.goals}</span></li>
      <li>${ITEM_ICON.patrol}<span>${text.start.patrol}</span></li>
    </ul>
    <div class="cards">${levels}</div>
    <a class="lang" href="?lang=${other.id}" lang="${other.id}" hreflang="${other.id}">${other.name}</a>`,
    (button) => onStart(button.dataset.level as Level),
  );
}

const rewardLine = ([item, n]: [string, number]) =>
  `<span class="gain">${ITEM_ICON[item as Item]}<span>${n} ${t().item[item as Item][n === 1 ? 0 : 1]}</span></span>`;

export interface WeekResult {
  week: number;
  offer: readonly [Reward, Reward];
  /** Auftrag der vergangenen und der nächsten Woche */
  order: Order | null;
  nextOrder: Order | null;
}

const gains = (r: Reward) => Object.entries(r).map(rewardLine).join('');

export function showReward(
  root: HTMLElement,
  { week, offer, order, nextOrder }: WeekResult,
  onPick: (i: 0 | 1) => void,
): void {
  const text = t();
  const cards = offer.map((r, i) => `<button class="card" data-reward="${i}">${gains(r)}</button>`).join('');
  const done = order?.state === 'done';
  const past = order
    ? `<p class="past ${done ? 'yes' : 'no'}">${done ? CHECK_ICON : CLOSE_ICON}<b>${done ? text.order.done : text.order.failed}</b>${done ? gains(order.bonus) : ''}</p>`
    : '';
  const next = nextOrder
    ? `<div class="next"><span>${text.order.next}</span><b>${orderText(nextOrder.goal)}</b><span class="bonus">${text.order.bonus}: ${gains(nextOrder.bonus)}</span></div>`
    : '';
  showDialog(
    root,
    `<h2>${text.reward.title(week)}</h2>${past}<p>${text.reward.question}</p><div class="cards">${cards}</div>${next}`,
    (button) => onPick(button.dataset.reward === '1' ? 1 : 0),
  );
}

export interface CityResult {
  stars: number;
  neverFull: boolean;
  ordersDone: number;
  score: number;
}

/** Ziel erreicht: weiterspielen oder die Partie hier beenden. */
export function showWon(root: HTMLElement, city: CityResult, on: { more(): void; stop(): void }): void {
  const text = t().goal;
  const reason = (met: boolean, label: string) =>
    `<li class="${met ? 'yes' : 'no'}">${met ? CHECK_ICON : CLOSE_ICON}<span>${label}</span></li>`;
  showDialog(
    root,
    `<h2>${text.title}</h2>
    <p>${text.text}</p>
    ${starRow(city.stars)}
    <ul class="reasons">
      ${reason(true, text.done)}
      ${reason(city.neverFull, text.neverFull)}
      ${reason(city.ordersDone >= STAR_ORDERS, text.orders(city.ordersDone))}
    </ul>
    <p class="final"><b>${city.score}</b> ${t().over.trips}</p>
    <button class="primary" data-action="more">${text.more}</button>
    <button class="secondary" data-action="stop">${text.stop}</button>`,
    (button) => (button.dataset.action === 'more' ? on.more() : on.stop()),
  );
}

export interface GameResult {
  score: number;
  best: number;
  isRecord: boolean;
  week: number;
  /** 0, wenn die Stadt nicht geschafft ist */
  stars: number;
  /** Nach dem Ziel freiwillig beendet */
  stopped: boolean;
}

export interface GameOverBoard {
  loaded: Promise<Loaded>;
  /** Zuletzt verwendeter Name */
  name: string;
  /** Trägt die Partie ein. */
  enter(name: string): Promise<Entered>;
}

export function showGameOver(
  root: HTMLElement,
  result: GameResult,
  board: GameOverBoard,
  on: { again(): void; change(): void },
): void {
  const text = t().over;
  const dialog = showDialog(
    root,
    `<h2>${result.stopped ? t().goal.title : text.title}</h2>
    ${result.stars > 0 ? starRow(result.stars) : ''}
    <p>${result.stopped ? t().goal.stopped : text.text(result.week)}</p>
    <p class="final"><b>${result.score}</b> ${text.trips}</p>
    <p>${result.isRecord ? text.record : text.best(result.best)}</p>
    <div data-board><p>${t().board.loading}</p></div>
    <button class="primary" data-action="again">${text.again}</button>
    <button class="secondary" data-action="change">${text.change}</button>`,
    (button) => (button.dataset.action === 'change' ? on.change() : on.again()),
  );
  const place = dialog.querySelector<HTMLElement>('[data-board]')!;
  void board.loaded.then((loaded) => offerEntry(place, loaded, result.score, board));
}

/** Formular, wenn die Partie in eine der Listen kommt, sonst die Liste. */
function offerEntry(place: HTMLElement, { online, local }: Loaded, score: number, board: GameOverBoard): void {
  const everywhere = online && rankOf(online, score);
  const here = rankOf(local, score);
  const rank = everywhere ?? here;
  if (rank === null) {
    place.innerHTML = boardTable(online ?? local);
    return;
  }
  const text = t().over;
  const where = everywhere !== null ? 'all' : online ? 'here' : null;
  place.innerHTML = `<form class="enter">
      <label for="player">${text.rank(rank, where)}</label>
      <input id="player" name="name" maxlength="${NAME_MAX}" autocomplete="nickname" enterkeyhint="done" />
      <button type="submit">${text.enter}</button>
      <p role="alert"></p>
      ${everywhere !== null ? `<p>${text.public}</p>` : ''}
    </form>`;
  const form = place.querySelector('form')!;
  const input = form.querySelector('input')!;
  const button = form.querySelector('button')!;
  input.value = board.name;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cleanName(input.value);
    if (name === '') input.focus();
    if (name === '' || button.disabled) return;
    button.disabled = true; // kein zweiter Eintrag durch doppeltes Tippen
    const entered = await board.enter(name);
    if (entered.ok) {
      place.innerHTML = `${boardTable(entered.entries, entered.rank)}${entered.note && `<p>${entered.note}</p>`}`;
      return;
    }
    form.querySelector('[role="alert"]')!.textContent = entered.message;
    button.disabled = false;
    input.select();
  });
}

/** Bestenlisten beider Stufen, `level` ist zuerst zu sehen. */
export function showBoard(
  root: HTMLElement,
  boards: Record<Level, Promise<Loaded>>,
  level: Level,
  onClose: () => void,
): void {
  const text = t().board;
  const tab = (id: string, label: string) => `<button data-tab="${id}">${label}</button>`;
  const dialog = showDialog(
    root,
    `<h2>${text.title}</h2>
    <div class="tabs" role="group" aria-label="${text.level}">${tab('normal', t().level.normal)}${tab('rushhour', t().level.rushhour)}</div>
    <div class="tabs small" role="group" aria-label="${text.whose}" data-scope hidden>${tab('online', text.all)}${tab('local', text.here)}</div>
    <div data-board><p>${t().board.loading}</p></div>
    <button class="primary" data-action="close">${t().close}</button>`,
    onClose,
  );
  let shown = level;
  let scope: 'online' | 'local' = 'online';
  const show = async () => {
    for (const el of dialog.querySelectorAll<HTMLElement>('[data-tab]')) {
      el.setAttribute('aria-pressed', String(el.dataset.tab === shown || el.dataset.tab === scope));
    }
    const wanted = shown;
    const loaded = await boards[wanted];
    if (wanted !== shown) return; // inzwischen umgeschaltet
    dialog.querySelector<HTMLElement>('[data-scope]')!.hidden = loaded.online === null;
    dialog.querySelector('[data-board]')!.innerHTML =
      (boardTable(loaded[scope] ?? loaded.local) || `<p>${text.empty}</p>`) + (loaded.online || loaded.localOnly ? '' : `<p class="note">${text.offline}</p>`);
  };
  dialog.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-tab]')?.dataset.tab;
    if (id === 'normal' || id === 'rushhour') shown = id;
    else if (id === 'online' || id === 'local') scope = id;
    else return;
    void show();
  });
  void show();
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Tabelle mit hervorgehobenem Platz `own`, leer ohne Einträge. */
function boardTable(entries: readonly Entry[], own: number | null = null): string {
  if (entries.length === 0) return '';
  const date = new Intl.DateTimeFormat(t().locale, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const [rank, ...columns] = t().board.columns;
  const row = (e: Entry, i: number) =>
    `<tr${i + 1 === own ? ' class="own"' : ''}>
      <td>${i + 1}</td> <td>${escape(e.name)}</td> <td>${e.score}</td> <td>${e.week ?? '–'}</td>
      <td>${e.at === null ? '–' : date.format(e.at)}</td>
    </tr>`;
  return `<table class="board">
    <thead><tr><th><span class="sr">${rank}</span></th>${columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${entries.map(row).join('')}</tbody>
  </table>`;
}
