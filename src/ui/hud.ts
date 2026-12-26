import { GOAL_WEEKS } from '../sim/config';
import type { Game } from '../sim/game';
import { progressOf } from '../sim/orders';
import type { Item } from '../sim/rewards';
import { orderText, t } from './i18n';
import { CLOSE_ICON, FAST_ICON, FLAG_ICON, ITEM_ICON, OVERVIEW_ICON, PAUSE_ICON, PLAY_ICON, TROPHY_ICON } from './icons';

/** Werkzeuge, die das Tippen auf die Karte umschalten */
export type Tool = 'road' | 'widen';

export interface HudState {
  best: number;
  paused: boolean;
  speed: 1 | 3;
  tool: Tool | null;
  zoomed: boolean;
}

export interface HudHandlers {
  pause(): void;
  speed(s: 1 | 3): void;
  tool(t: Tool): void;
  overview(): void;
  board(): void;
}

const STOCK: readonly Item[] = ['stop', 'priority', 'signal', 'roundabout', 'oneWay', 'patrol'];

const stockItem = (item: Item) =>
  `<span class="stock" title="${t().item[item][1]}">${ITEM_ICON[item]}<b data-stock="${item}"></b><span class="sr">${t().item[item][1]}</span></span>`;

const toolButton = (tool: Tool) =>
  `<button class="tool" data-action="${tool}" aria-pressed="false" title="${t().tool[tool]}">${ITEM_ICON[tool]}<b data-stock="${tool}"></b><span class="sr">${t().tool[tool]}</span></button>`;

/** Auftrag der Woche mit seinem Stand, leer ohne Auftrag */
function orderHtml(game: Game): string {
  if (!game.order) return '';
  const { goal, state } = game.order;
  const { now, limit } = progressOf(goal, game.weekStats);
  const count = limit === 0 ? '' : `${Math.floor(now)}/${limit}${goal.kind === 'patience' ? ' s' : ''}`;
  const failed = state === 'failed';
  return `${failed ? CLOSE_ICON : FLAG_ICON}<span>${orderText(goal)}</span><b>${failed ? t().order.missed : count}</b>`;
}

/** Leisten oben und unten. Schreibt nur ins Dokument, wenn sich etwas geändert hat. */
export class Hud {
  private readonly top = document.createElement('header');
  private readonly bottom = document.createElement('footer');
  private readonly overview = document.createElement('button');
  private readonly order = document.createElement('div');
  private last = '';

  constructor(root: HTMLElement, on: HudHandlers) {
    const text = t().hud;
    this.top.className = 'hud hud-top';
    this.top.innerHTML = `
      <div class="figure"><span>${text.score}</span><b data-hud="score">0</b></div>
      <div class="week"><span data-hud="week"></span><div class="weeks"></div></div>
      <button class="figure right" data-action="board" title="${t().board.title}">${TROPHY_ICON}<span>${text.best}</span><b data-hud="best">0</b></button>`;
    const board = this.top.querySelector<HTMLButtonElement>('[data-action="board"]')!;
    board.addEventListener('click', () => {
      board.blur();
      on.board();
    });
    this.bottom.className = 'hud hud-bottom';
    this.bottom.innerHTML = `
      <div class="stocks">${STOCK.map(stockItem).join('')}</div>
      ${toolButton('road')}
      ${toolButton('widen')}
      <div class="speeds" role="group" aria-label="${text.speed}">
        <button data-action="pause" aria-pressed="false" title="${text.pause} (${text.pauseKey})">${PAUSE_ICON}<span class="sr">${text.pause}</span></button>
        <button data-action="normal" aria-pressed="false" title="${text.normal} (1)">${PLAY_ICON}<span class="sr">${text.normal}</span></button>
        <button data-action="fast" aria-pressed="false" title="${text.fast} (2)">${FAST_ICON}<span class="sr">${text.fast}</span></button>
      </div>`;
    this.overview.className = 'overview';
    this.overview.dataset.action = 'overview';
    this.overview.title = `${text.overview} (0)`;
    this.overview.hidden = true;
    this.overview.innerHTML = `${OVERVIEW_ICON}<span>${text.overview}</span>`;
    this.overview.addEventListener('click', () => {
      this.overview.blur();
      on.overview();
    });
    this.order.className = 'order';
    this.order.hidden = true;
    root.append(this.top, this.bottom, this.overview, this.order);
    this.bottom.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('[data-action]');
      if (!button) return;
      button.blur(); // sonst löst die Leertaste den Knopf statt die Pause aus
      const { action } = button.dataset;
      if (action === 'pause') on.pause();
      else if (action === 'normal') on.speed(1);
      else if (action === 'fast') on.speed(3);
      else if (action === 'road' || action === 'widen') on.tool(action);
    });
  }

  update(game: Game, state: HudState): void {
    const progress = Math.round(game.weekProgress * 200) / 2;
    const order = orderHtml(game);
    const key = JSON.stringify([order, game.score, game.week, progress, game.inventory, game.level, state]);
    if (key === this.last) return;
    this.last = key;
    this.order.hidden = order === '';
    this.order.innerHTML = order;
    this.order.classList.toggle('failed', game.order?.state === 'failed');
    this.set(this.top, 'score', String(game.score));
    this.set(this.top, 'best', String(Math.max(state.best, game.score)));
    this.set(this.top, 'week', t().hud.week(game.week, game.level));
    this.showWeeks(game.week, progress);
    for (const item of [...STOCK, 'road', 'widen'] as const) {
      const b = this.bottom.querySelector<HTMLElement>(`[data-stock="${item}"]`)!;
      b.textContent = String(game.inventory[item]);
      b.parentElement!.classList.toggle('empty', game.inventory[item] === 0);
    }
    this.press('pause', state.paused);
    this.press('normal', !state.paused && state.speed === 1);
    this.press('fast', !state.paused && state.speed === 3);
    this.press('road', state.tool === 'road');
    this.press('widen', state.tool === 'widen');
    this.overview.hidden = !state.zoomed;
  }

  /** Ein Abschnitt pro Woche bis zum Ziel, danach nur noch die laufende */
  private showWeeks(week: number, progress: number): void {
    const place = this.top.querySelector('.weeks')!;
    const [count, now] = week > GOAL_WEEKS ? [1, 1] : [GOAL_WEEKS, week];
    if (place.childElementCount !== count) place.innerHTML = '<i></i>'.repeat(count);
    for (const [i, part] of [...place.children].entries()) {
      (part as HTMLElement).style.setProperty('--fill', `${i + 1 < now ? 100 : i + 1 === now ? progress : 0}%`);
    }
  }

  private set(bar: HTMLElement, name: string, text: string): void {
    bar.querySelector(`[data-hud="${name}"]`)!.textContent = text;
  }

  private press(action: string, on: boolean): void {
    this.bottom
      .querySelector(`[data-action="${action}"]`)!
      .setAttribute('aria-pressed', String(on));
  }
}
