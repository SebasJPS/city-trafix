import type { Game } from '../sim/game';
import type { Item } from '../sim/rewards';
import { FAST_ICON, ITEM_ICON, OVERVIEW_ICON, PAUSE_ICON, PLAY_ICON } from './icons';
import { ITEM_NAME } from './messages';

export interface HudState {
  best: number;
  paused: boolean;
  speed: 1 | 3;
  roadMode: boolean;
  zoomed: boolean;
}

export interface HudHandlers {
  pause(): void;
  speed(s: 1 | 3): void;
  roadMode(): void;
  overview(): void;
}

const STOCK: readonly Item[] = ['stop', 'priority', 'signal', 'roundabout', 'oneWay'];

const stockItem = (item: Item) =>
  `<span class="stock" title="${ITEM_NAME[item][1]}">${ITEM_ICON[item]}<b data-stock="${item}"></b><span class="sr">${ITEM_NAME[item][1]}</span></span>`;

/** Leisten oben und unten. Schreibt nur ins Dokument, wenn sich etwas geändert hat. */
export class Hud {
  private readonly top = document.createElement('header');
  private readonly bottom = document.createElement('footer');
  private readonly overview = document.createElement('button');
  private last = '';

  constructor(root: HTMLElement, on: HudHandlers) {
    this.top.className = 'hud hud-top';
    this.top.innerHTML = `
      <div class="figure"><span>Fahrten</span><b data-hud="score">0</b></div>
      <div class="week"><span data-hud="week">Woche 1</span><div class="bar"><i data-hud="progress"></i></div></div>
      <div class="figure right"><span>Bestwert</span><b data-hud="best">0</b></div>`;
    this.bottom.className = 'hud hud-bottom';
    this.bottom.innerHTML = `
      <div class="stocks">${STOCK.map(stockItem).join('')}</div>
      <button class="road" data-action="road" aria-pressed="false" title="Strassen bauen">${ITEM_ICON.road}<b data-stock="road"></b><span class="sr">Strassen bauen</span></button>
      <div class="speeds" role="group" aria-label="Tempo">
        <button data-action="pause" aria-pressed="false" title="Pause (Leertaste)">${PAUSE_ICON}<span class="sr">Pause</span></button>
        <button data-action="normal" aria-pressed="false" title="Normal (1)">${PLAY_ICON}<span class="sr">Normal</span></button>
        <button data-action="fast" aria-pressed="false" title="Schnell (2)">${FAST_ICON}<span class="sr">Schnell</span></button>
      </div>`;
    this.overview.className = 'overview';
    this.overview.dataset.action = 'overview';
    this.overview.title = 'Ganze Stadt (0)';
    this.overview.hidden = true;
    this.overview.innerHTML = `${OVERVIEW_ICON}<span>Ganze Stadt</span>`;
    this.overview.addEventListener('click', () => {
      this.overview.blur();
      on.overview();
    });
    root.append(this.top, this.bottom, this.overview);
    this.bottom.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('[data-action]');
      if (!button) return;
      button.blur(); // sonst löst die Leertaste den Knopf statt die Pause aus
      const { action } = button.dataset;
      if (action === 'pause') on.pause();
      else if (action === 'normal') on.speed(1);
      else if (action === 'fast') on.speed(3);
      else if (action === 'road') on.roadMode();
    });
  }

  update(game: Game, state: HudState): void {
    const progress = Math.round(game.weekProgress * 200) / 2;
    const key = JSON.stringify([game.score, game.week, progress, game.inventory, state]);
    if (key === this.last) return;
    this.last = key;
    this.set(this.top, 'score', String(game.score));
    this.set(this.top, 'best', String(Math.max(state.best, game.score)));
    this.set(this.top, 'week', `Woche ${game.week}`);
    this.top.querySelector<HTMLElement>('[data-hud="progress"]')!.style.width = `${progress}%`;
    for (const item of [...STOCK, 'road'] as const) {
      const b = this.bottom.querySelector<HTMLElement>(`[data-stock="${item}"]`)!;
      b.textContent = String(game.inventory[item]);
      b.parentElement!.classList.toggle('empty', game.inventory[item] === 0);
    }
    this.press('pause', state.paused);
    this.press('normal', !state.paused && state.speed === 1);
    this.press('fast', !state.paused && state.speed === 3);
    this.press('road', state.roadMode);
    this.overview.hidden = !state.zoomed;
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
