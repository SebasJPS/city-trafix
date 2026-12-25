import type { Point } from '../render/pose';
import { GREEN_MAX, GREEN_MIN } from '../sim/config';
import type { Game, Result } from '../sim/game';
import { mainArms } from '../sim/junctions';
import type { Network } from '../sim/network';
import type { Item } from '../sim/rewards';
import type { Control, Dir, NodeId, SelectableControl } from '../sim/types';
import { CLOSE_ICON, ITEM_ICON, RIGHT_ICON } from './icons';
import { REASON_TEXT, showToast } from './messages';

type OptionId = 'plain' | 'stop' | 'priority' | 'signal' | 'roundabout';

const OPTIONS: readonly { id: OptionId; label: string; item: Item | null; hint: string }[] = [
  { id: 'plain', label: 'Rechts vor links', item: null, hint: 'Gratis, stockt aber bei viel Verkehr.' },
  { id: 'stop', label: 'Stopp', item: 'stop', hint: 'Tippe auf die Arme, die anhalten sollen.' },
  { id: 'priority', label: 'Vorfahrt', item: 'priority', hint: 'Tippe auf einen Arm, um ihm Vorfahrt zu geben.' },
  { id: 'signal', label: 'Ampel', item: 'signal', hint: 'Mehr Grün für die Richtung mit mehr Verkehr. Leeres Grün endet früher.' },
  { id: 'roundabout', label: 'Kreisel', item: 'roundabout', hint: 'Gut, wenn aus allen Richtungen ähnlich viel kommt.' },
];

const ARM_NAME = ['Norden', 'Osten', 'Süden', 'Westen'] as const;
const ARM_ROTATION = [0, 90, 180, 270] as const;

function optionOf(c: Control): OptionId {
  if (c.kind === 'rightOfWay') return c.stops.length > 0 ? 'stop' : 'plain';
  return c.kind === 'driveway' || c.kind === 'police' ? 'plain' : c.kind;
}

/** Sinnvoller Anfang: die breite oder durchgehende Strasse hat Vorfahrt, ein anderer Arm hält. */
function initialControl(id: OptionId, net: Network, node: NodeId): SelectableControl {
  const main = mainArms(net, node);
  switch (id) {
    case 'plain':
      return { kind: 'rightOfWay', stops: [] };
    case 'stop':
      return { kind: 'rightOfWay', stops: [net.streetArms(node).find((d) => !main.includes(d))!] };
    case 'priority':
      return { kind: 'priority', main };
    case 'signal':
      return { kind: 'signal', green: [5, 5], since: 0 };
    case 'roundabout':
      return { kind: 'roundabout' };
  }
}

/** Auswahl der Regel für eine Kreuzung. */
export class JunctionPanel {
  node: NodeId | null = null;
  private el: HTMLElement | null = null;
  private game: Game | null = null;
  private anchor: Point = { x: 0, y: 0 };
  private live = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly onClose: () => void = () => {},
  ) {}

  open(game: Game, node: NodeId, at: Point): void {
    this.close();
    this.game = game;
    this.node = node;
    const el = document.createElement('section');
    el.className = 'panel';
    el.setAttribute('aria-label', 'Regel für diese Kreuzung');
    el.addEventListener('click', (e) => this.onClick(e));
    el.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('[data-arm]')) {
        e.preventDefault();
        this.onClick(e);
      }
    });
    el.addEventListener('input', (e) => this.onInput(e));
    this.el = el;
    this.root.append(el);
    this.anchor = at;
    this.render();
  }

  /** Höhe, die das Panel gerade einnimmt. */
  get height(): number {
    return this.el?.offsetHeight ?? 0;
  }

  /** Hält Streife und Warnung aktuell, der Rest ändert sich nur durch Bedienung. */
  update(): void {
    const place = this.el?.querySelector('[data-live]');
    if (!place) return;
    const html = this.liveContent();
    if (html === this.live) return;
    this.live = html;
    place.innerHTML = html;
  }

  close(): void {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    this.node = null;
    this.onClose();
  }

  /** Neben der Kreuzung, aber immer ganz im Bild. Auf schmalen Schirmen regelt das CSS. */
  private place(): void {
    const at = this.anchor;
    const { offsetWidth: w, offsetHeight: h } = this.el!;
    const [vw, vh] = [window.innerWidth, window.innerHeight];
    const left = at.x + 48 + w < vw - 12 ? at.x + 48 : at.x - 48 - w;
    this.el!.style.left = `${Math.min(vw - w - 12, Math.max(12, left))}px`;
    this.el!.style.top = `${Math.min(vh - h - 96, Math.max(72, at.y - h / 2))}px`;
  }

  private render(): void {
    const focused = this.el!.contains(document.activeElement)
      ? ['option', 'arm'].map((k) => [k, document.activeElement!.getAttribute(`data-${k}`)] as const)
      : [];
    this.renderContent();
    this.live = '';
    this.update();
    this.place();
    for (const [k, v] of focused) {
      if (v !== null) this.el!.querySelector<HTMLElement>(`[data-${k}="${v}"]`)?.focus();
    }
  }

  private renderContent(): void {
    const game = this.game!;
    const control = game.ruleAt(this.node!);
    const current = optionOf(control);
    const buttons = OPTIONS.map(({ id, label, item }) => {
      const left = item ? game.inventory[item] : null;
      const disabled = left === 0 && id !== current;
      return `<button data-option="${id}" aria-pressed="${id === current}" ${disabled ? 'disabled' : ''}>
        ${item ? ITEM_ICON[item] : RIGHT_ICON}<span>${label}</span>${left === null ? '' : `<b>${left}</b>`}</button>`;
    }).join('');
    this.el!.innerHTML = `
      <button class="close" data-action="close">${CLOSE_ICON}<span class="sr">Schliessen</span></button>
      <div class="options">${buttons}</div>
      <p class="hint">${OPTIONS.find((o) => o.id === current)!.hint}</p>
      ${current === 'stop' || current === 'priority' ? this.sketch(control) : ''}
      ${control.kind === 'signal' ? this.sliders(control.green) : ''}
      <div data-live></div>`;
  }

  private liveContent(): string {
    const game = this.game!;
    const node = this.node!;
    const accident = game.accidents.at(node);
    const alert = accident
      ? `Unfall! Ohne Streife in ${Math.ceil(accident.left)} s geräumt.`
      : game.accidents.isDangerous(node)
        ? 'Unfallgefahr! Eine feste Regel senkt das Risiko.'
        : '';
    const stays = game.police.leavesIn(node, game.time);
    const free = game.inventory.patrol;
    const idle = game.ruleAt(node).kind === 'roundabout' && !accident;
    const label =
      stays !== null
        ? `Streife hier, noch ${Math.ceil(stays - 1e-6)} s`
        : idle
          ? 'Kreisel braucht keine Streife'
          : free > 0
            ? 'Streife schicken'
            : `Streife bereit in ${Math.ceil(game.police.readyIn(game.time) - 1e-6)} s`;
    const off = stays !== null || idle || free < 1;
    return `${alert && `<p class="alert">${alert}</p>`}
      <button class="patrol" data-action="patrol" ${off ? 'disabled' : ''}>${ITEM_ICON.patrol}<span>${label}</span>${off ? '' : `<b>${free}</b>`}</button>`;
  }

  private sketch(control: Control): string {
    const arms = this.game!.net.streetArms(this.node!);
    const marked = control.kind === 'priority' ? control.main : control.kind === 'rightOfWay' ? control.stops : [];
    const word = control.kind === 'priority' ? 'Vorfahrt' : 'Stopp';
    const buttons = arms
      .map((d) => {
        const on = marked.includes(d);
        return `<g data-arm="${d}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${word} ${ARM_NAME[d]}" class="${on ? `on ${control.kind}` : ''}" transform="rotate(${ARM_ROTATION[d]} 75 75)">
          <rect x="53" y="4" width="44" height="52" rx="10"/><circle cx="75" cy="26" r="9"/></g>`;
      })
      .join('');
    return `<svg class="sketch" viewBox="0 0 150 150" width="150" height="150"><rect class="mid" x="53" y="53" width="44" height="44"/>${buttons}</svg>`;
  }

  private sliders(green: readonly [number, number]): string {
    return ['Nord–Süd', 'Ost–West']
      .map(
        (name, i) => `<label class="slider"><span>${name}</span>
        <input type="range" data-phase="${i}" min="${GREEN_MIN}" max="${GREEN_MAX}" step="1" value="${green[i]}" />
        <output>${green[i]} s</output></label>`,
      )
      .join('');
  }

  private apply(control: SelectableControl): boolean {
    return this.report(this.game!.setControl(this.node!, control));
  }

  private report(result: Result): boolean {
    if (!result.ok) showToast(this.root, REASON_TEXT[result.reason]);
    return result.ok;
  }

  private onClick(e: Event): void {
    const target = e.target as Element;
    if (target.closest('[data-action="close"]')) return this.close();
    if (target.closest('[data-action="patrol"]')) {
      this.report(this.game!.sendPatrol(this.node!));
      return this.update();
    }
    const control = this.game!.ruleAt(this.node!);
    const option = target.closest<HTMLButtonElement>('[data-option]');
    if (option && !option.disabled) {
      const id = option.dataset.option as OptionId;
      if (id !== optionOf(control)) this.apply(initialControl(id, this.game!.net, this.node!));
      return this.render();
    }
    const arm = target.closest('[data-arm]');
    if (arm) {
      this.toggleArm(control, Number(arm.getAttribute('data-arm')) as Dir);
      this.render();
    }
  }

  private toggleArm(control: Control, arm: Dir): void {
    if (control.kind === 'priority') {
      if (!control.main.includes(arm)) this.apply({ kind: 'priority', main: [control.main[1], arm] });
    } else if (control.kind === 'rightOfWay') {
      const stops = control.stops.includes(arm)
        ? control.stops.filter((d) => d !== arm)
        : [...control.stops, arm];
      this.apply({ kind: 'rightOfWay', stops });
    }
  }

  private onInput(e: Event): void {
    const slider = e.target as HTMLInputElement;
    const control = this.game!.ruleAt(this.node!);
    if (control.kind !== 'signal') return;
    const green: [number, number] = [...control.green];
    green[Number(slider.dataset.phase)] = Number(slider.value);
    this.apply({ ...control, green });
    slider.parentElement!.querySelector('output')!.textContent = `${slider.value} s`;
  }
}
