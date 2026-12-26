import { SHALLOW } from '../render/camera';
import type { Point } from '../render/pose';
import { GREEN_MAX, GREEN_MIN } from '../sim/config';
import type { Game, Result } from '../sim/game';
import { mainArms } from '../sim/junctions';
import type { Network } from '../sim/network';
import type { Item } from '../sim/rewards';
import type { Control, Dir, NodeId, SelectableControl } from '../sim/types';
import { type OptionId, t } from './i18n';
import { AXIS_ICON, CLOSE_ICON, ITEM_ICON, RIGHT_ICON } from './icons';
import { showToast } from './messages';

const OPTIONS: readonly { id: OptionId; item: Item | null }[] = [
  { id: 'plain', item: null },
  { id: 'stop', item: 'stop' },
  { id: 'priority', item: 'priority' },
  { id: 'signal', item: 'signal' },
  { id: 'roundabout', item: 'roundabout' },
];

const ARM_ROTATION = [0, 90, 180, 270] as const;
/** Legt die Skizze so schräg wie die Stadt. Die Mitte bei 75, 75 kommt in die Bildmitte. */
const SKETCH_TILT = `matrix(${SHALLOW.x} ${SHALLOW.y} ${-SHALLOW.x} ${SHALLOW.y} 106 ${62 - 150 * SHALLOW.y})`;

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
    el.setAttribute('aria-label', t().panel.label);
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
    const buttons = OPTIONS.map(({ id, item }) => {
      const left = item ? game.inventory[item] : null;
      const disabled = left === 0 && id !== current;
      return `<button data-option="${id}" aria-pressed="${id === current}" ${disabled ? 'disabled' : ''}>
        ${item ? ITEM_ICON[item] : RIGHT_ICON}<span>${t().panel.option[id].label}</span>${left === null ? '' : `<b>${left}</b>`}</button>`;
    }).join('');
    this.el!.innerHTML = `
      <button class="close" data-action="close">${CLOSE_ICON}<span class="sr">${t().close}</span></button>
      <div class="options">${buttons}</div>
      <p class="hint">${t().panel.option[current].hint}</p>
      ${current === 'stop' || current === 'priority' ? this.sketch(control) : ''}
      ${control.kind === 'signal' ? this.sliders(control.green) : ''}
      <div data-live></div>`;
  }

  private liveContent(): string {
    const game = this.game!;
    const node = this.node!;
    const text = t().panel;
    const accident = game.accidents.at(node);
    const alert = accident
      ? text.accident(Math.ceil(accident.left))
      : game.accidents.isDangerous(node)
        ? text.danger
        : '';
    const stays = game.police.leavesIn(node, game.time);
    const free = game.inventory.patrol;
    const idle = game.ruleAt(node).kind === 'roundabout' && !accident;
    const label =
      stays !== null
        ? text.patrolHere(Math.ceil(stays - 1e-6))
        : idle
          ? text.patrolIdle
          : free > 0
            ? text.patrolSend
            : text.patrolReady(Math.ceil(game.police.readyIn(game.time) - 1e-6));
    const off = stays !== null || idle || free < 1;
    return `${alert && `<p class="alert">${alert}</p>`}
      <button class="patrol" data-action="patrol" ${off ? 'disabled' : ''}>${ITEM_ICON.patrol}<span>${label}</span>${off ? '' : `<b>${free}</b>`}</button>`;
  }

  private sketch(control: Control): string {
    const arms = this.game!.net.streetArms(this.node!);
    const marked = control.kind === 'priority' ? control.main : control.kind === 'rightOfWay' ? control.stops : [];
    const word = t().panel.option[control.kind === 'priority' ? 'priority' : 'stop'].label;
    const buttons = arms
      .map((d) => {
        const on = marked.includes(d);
        return `<g data-arm="${d}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${word} ${t().panel.arms[d]}" class="${on ? `on ${control.kind}` : ''}" transform="rotate(${ARM_ROTATION[d]} 75 75)">
          <rect x="53" y="4" width="44" height="52" rx="10"/><circle cx="75" cy="26" r="9"/></g>`;
      })
      .join('');
    return `<svg class="sketch" viewBox="0 0 212 124" width="212" height="124"><g transform="${SKETCH_TILT}"><rect class="mid" x="53" y="53" width="44" height="44"/>${buttons}</g></svg>`;
  }

  private sliders(green: readonly [number, number]): string {
    return t()
      .panel.axes
      .map(
        (name, i) => `<label class="slider">${AXIS_ICON[i]}
        <input type="range" aria-label="${name}" data-phase="${i}" min="${GREEN_MIN}" max="${GREEN_MAX}" step="1" value="${green[i]}" />
        <output>${green[i]} s</output></label>`,
      )
      .join('');
  }

  private apply(control: SelectableControl): boolean {
    return this.report(this.game!.setControl(this.node!, control));
  }

  private report(result: Result): boolean {
    if (!result.ok) showToast(this.root, t().reason[result.reason]);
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
