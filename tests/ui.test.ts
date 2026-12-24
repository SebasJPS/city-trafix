// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Loop } from '../src/loop';
import { Game, type Reason } from '../src/sim/game';
import { mainArms } from '../src/sim/junctions';
import { laneBetween, Network, nodeAt } from '../src/sim/network';
import { showGameOver, showReward } from '../src/ui/dialogs';
import { Hud } from '../src/ui/hud';
import { JunctionPanel } from '../src/ui/junctionPanel';
import { REASON_TEXT, showToast } from '../src/ui/messages';
import { street } from './helpers/nets';
import { grownUntil } from './helpers/play';

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="ui"></div>';
  root = document.querySelector('#ui')!;
});

const click = (selector: string) => {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`${selector} fehlt`);
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

function openPanel() {
  const game = new Game(4);
  const node = grownUntil(game, 2)[0]!;
  Object.assign(game.inventory, { stop: 4, priority: 2, signal: 1, roundabout: 0, oneWay: 3, road: 0 });
  const set = vi.spyOn(game, 'setControl');
  const panel = new JunctionPanel(root);
  panel.open(game, node, { x: 100, y: 100 });
  return { game, node, set, panel, arms: game.net.streetArms(node) };
}

describe('Kreuzungspanel', () => {
  test('setzt eine Ampel', () => {
    const { game, node, set } = openPanel();
    click('[data-option="signal"]');
    expect(set).toHaveBeenCalledWith(node, expect.objectContaining({ kind: 'signal' }));
    expect(game.controlAt(node).kind).toBe('signal');
    expect(root.querySelectorAll('input[type="range"]')).toHaveLength(2);
  });

  test('Regler ändert die Grünzeit', () => {
    const { game, node } = openPanel();
    click('[data-option="signal"]');
    const slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect([slider.min, slider.max]).toEqual(['2', '12']);
    slider.value = '9';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(game.controlAt(node)).toMatchObject({ green: [9, 5] });
    expect(slider.isConnected).toBe(true); // beim Ziehen darf der Regler nicht ersetzt werden
  });

  test('ohne Vorrat ist die Option deaktiviert', () => {
    openPanel();
    const option = (id: string) => root.querySelector<HTMLButtonElement>(`[data-option="${id}"]`)!;
    expect(option('roundabout').disabled).toBe(true);
    expect(option('signal').disabled).toBe(false);
    click('[data-option="signal"]');
    expect(option('signal').disabled).toBe(false); // schon gesetzt, also wählbar
  });

  test('Stopp an einzelnen Armen', () => {
    const { game, node, arms } = openPanel();
    click('[data-option="stop"]');
    const first = game.controlAt(node);
    if (first.kind !== 'rightOfWay') throw new Error('falsche Regel');
    expect(first.stops).toHaveLength(1);
    const other = arms.find((d) => !first.stops.includes(d))!;
    click(`[data-arm="${other}"]`);
    expect(game.controlAt(node)).toMatchObject({ stops: expect.arrayContaining([other, first.stops[0]]) });
    expect(game.inventory.stop).toBe(2);
    click(`[data-arm="${other}"]`);
    expect(game.inventory.stop).toBe(3);
  });

  test('Vorfahrt: ein neuer Arm ersetzt einen alten', () => {
    const { game, node, arms } = openPanel();
    click('[data-option="priority"]');
    const c = game.controlAt(node);
    if (c.kind !== 'priority') throw new Error('falsche Regel');
    const other = arms.find((d) => !c.main.includes(d))!;
    click(`[data-arm="${other}"]`);
    expect(game.controlAt(node)).toMatchObject({ main: [c.main[1], other] });
  });

  test('Arme gehen auch mit der Tastatur', () => {
    const { game } = openPanel();
    click('[data-option="stop"]');
    const arm = root.querySelector('[data-arm][aria-pressed="false"]')!;
    arm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(game.inventory.stop).toBe(2);
  });

  test('bleibt im Bild, auch wenn es wächst', () => {
    // jsdom kennt kein Layout: mit Skizze ist das Panel höher als ohne.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.querySelector('.sketch') ? 450 : 290;
    });
    const game = new Game(4);
    const node = grownUntil(game, 2)[0]!;
    new JunctionPanel(root).open(game, node, { x: 100, y: window.innerHeight - 100 });
    click('[data-option="stop"]');
    const top = parseFloat(root.querySelector<HTMLElement>('.panel')!.style.top);
    expect(top + 450).toBeLessThanOrEqual(window.innerHeight);
    vi.restoreAllMocks();
  });

  test('schliessen', () => {
    const { panel } = openPanel();
    panel.close();
    expect(panel.node).toBeNull();
    expect(root.querySelector('.panel')).toBeNull();
  });
});

test('Belohnung bucht einmal bei schnellem Doppelklick', () => {
  const game = new Game(1);
  while (game.status === 'running') game.step();
  const picks: number[] = [];
  showReward(root, game.week, game.offer!, (i) => {
    picks.push(i);
    game.chooseReward(i);
  });
  const card = root.querySelector<HTMLButtonElement>('[data-reward="0"]')!;
  card.click();
  card.click();
  expect(picks).toEqual([0]);
  expect(game.week).toBe(2);
  expect(root.querySelector('.dialog')).toBeNull();
});

test('die Leertaste wählt keine Belohnung, wenn der Dialog gerade erscheint', () => {
  showReward(root, 1, [{ signal: 2 }, { oneWay: 4 }], () => {});
  expect(document.activeElement).toBe(root.querySelector('.sheet'));
});

test('Spielende zeigt Punkte, Bestwert und Neustart', () => {
  const again = vi.fn();
  showGameOver(root, { score: 42, best: 42, isRecord: true, week: 3 }, again);
  expect(root.textContent).toContain('42');
  expect(root.textContent).toContain('Neuer Bestwert');
  click('[data-action="again"]');
  expect(again).toHaveBeenCalledOnce();
});

test('Ablehnung zeigt Text für jeden Grund', () => {
  const reasons: Reason[] = [
    'noStock', 'notJunction', 'badArms', 'unreachable', 'blocked', 'occupied', 'notYours', 'notNow',
  ];
  for (const r of reasons) {
    showToast(root, REASON_TEXT[r]);
    expect(root.querySelector('.toast')!.textContent).toBe(REASON_TEXT[r]);
    expect(REASON_TEXT[r].length).toBeGreaterThan(10);
  }
  expect(root.querySelectorAll('.toast')).toHaveLength(1);
});

test('Umbauen in der Pause', () => {
  const { game, node } = openPanel();
  const loop = new Loop(() => game.step(), () => {});
  loop.speed = 0;
  loop.frame(0);
  const { time } = game;
  click('[data-option="signal"]');
  loop.frame(200);
  expect(game.controlAt(node).kind).toBe('signal');
  expect(game.time).toBe(time);
});

test('HUD zeigt Stand und meldet Bedienung', () => {
  const game = new Game(1);
  const on = { pause: vi.fn(), speed: vi.fn(), tool: vi.fn(), overview: vi.fn() };
  const hud = new Hud(root, on);
  game.score = 17;
  hud.update(game, { best: 99, paused: false, speed: 1, tool: null, zoomed: false });
  expect(root.querySelector('[data-hud="score"]')!.textContent).toBe('17');
  expect(root.querySelector('[data-hud="best"]')!.textContent).toBe('99');
  expect(root.querySelector('[data-stock="signal"]')!.textContent).toContain('1');
  click('[data-action="pause"]');
  click('[data-action="fast"]');
  click('[data-action="road"]');
  expect(on.pause).toHaveBeenCalledOnce();
  expect(on.speed).toHaveBeenCalledWith(3);
  expect(on.tool).toHaveBeenCalledWith('road');
  click('[data-action="widen"]');
  expect(on.tool).toHaveBeenLastCalledWith('widen');
  const overview = root.querySelector<HTMLElement>('[data-action="overview"]')!;
  expect(overview.hidden).toBe(true);
  hud.update(game, { best: 99, paused: false, speed: 1, tool: null, zoomed: true });
  expect(overview.hidden).toBe(false);
  click('[data-action="overview"]');
  expect(on.overview).toHaveBeenCalledOnce();
});

test('Vorschlag für Vorfahrt und Stopp bevorzugt die breite Strasse', () => {
  const net = new Network();
  street(net, [4, 2], [4, 8]);
  street(net, [2, 5], [7, 5]);
  const n = nodeAt(4, 5);
  expect(mainArms(net, n)).toEqual([0, 2]);
  net.setWide(laneBetween(n, nodeAt(5, 5)), true);
  net.setWide(laneBetween(n, nodeAt(3, 5)), true);
  expect(mainArms(net, n)).toEqual([1, 3]);
  // Breite Strasse biegt ab
  net.setWide(laneBetween(n, nodeAt(3, 5)), false);
  net.setWide(laneBetween(n, nodeAt(4, 6)), true);
  expect(mainArms(net, n)).toEqual([1, 2]);
});
