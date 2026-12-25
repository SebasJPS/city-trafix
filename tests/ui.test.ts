// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Loop } from '../src/loop';
import { POLICE_S } from '../src/sim/config';
import { Game, type Reason } from '../src/sim/game';
import { mainArms } from '../src/sim/junctions';
import { laneBetween, Network, nodeAt } from '../src/sim/network';
import { showBoard, showGameOver, showReward, showStart } from '../src/ui/dialogs';
import { Hud } from '../src/ui/hud';
import type { Entry } from '../src/ui/leaderboard';
import { JunctionPanel } from '../src/ui/junctionPanel';
import { hideToast, REASON_TEXT, showToast } from '../src/ui/messages';
import { street } from './helpers/nets';
import { grownUntil, playCalm } from './helpers/play';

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

describe('Streife im Panel', () => {
  const button = () => root.querySelector<HTMLButtonElement>('[data-action="patrol"]')!;

  test('schickt sie los und zählt dann herunter, die gewählte Regel bleibt sichtbar', () => {
    const { game, node, panel } = openPanel();
    expect(button().textContent).toContain('Streife schicken');
    click('[data-action="patrol"]');
    expect(game.controlAt(node).kind).toBe('police');
    expect(root.querySelector('[data-option="plain"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain(`noch ${POLICE_S} s`);
    playCalm(game, 5);
    panel.update();
    expect(button().textContent).toContain(`noch ${POLICE_S - 5} s`);
    playCalm(game, POLICE_S - 4);
    panel.update();
    expect(button().disabled).toBe(true);
    expect(button().textContent).toMatch(/bereit in \d+ s/);
  });

  test('am Kreisel gibt es nichts zu regeln', () => {
    const { game, node, panel } = openPanel();
    game.inventory.roundabout = 1;
    game.setControl(node, { kind: 'roundabout' });
    panel.update();
    expect(button().disabled).toBe(true);
  });

  test('warnt vor einem Unfall und zeigt, wie lange einer noch dauert', () => {
    const { game, node, panel } = openPanel();
    const notice = () => root.querySelector('.alert')?.textContent ?? '';
    expect(notice()).toBe('');
    vi.spyOn(game.accidents, 'isDangerous').mockReturnValue(true);
    panel.update();
    expect(notice()).toContain('Unfallgefahr');
    const [a, b] = game.traffic.cars;
    game.accidents.active.set(node, { cars: [a!, b!], left: 13.2 });
    panel.update();
    expect(notice()).toContain('14 s');
  });
});

describe('Stufenwahl', () => {
  test.each(['normal', 'rushhour'] as const)('%s', (level) => {
    const start = vi.fn();
    showStart(root, start);
    click(`[data-level="${level}"]`);
    expect(start).toHaveBeenCalledExactlyOnceWith(level);
    expect(root.querySelector('.dialog')).toBeNull();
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

describe('Bestenliste', () => {
  const entry = (name: string, score: number): Entry => ({ name, score, week: 4, at: Date.UTC(2026, 11, 25, 12) });
  const rows = () => [...root.querySelectorAll('.board tbody tr')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
  const over = (entries: Entry[], score: number, name = '') => {
    const again = vi.fn();
    const change = vi.fn();
    const enter = vi.fn(async (n: string) => [entry(n, score), ...entries]);
    showGameOver(root, { score, best: 50, isRecord: false, week: 3 }, { entries, name, enter }, { again, change });
    return { again, change, enter };
  };
  const submit = (name: string) => {
    root.querySelector<HTMLInputElement>('input[name="name"]')!.value = name;
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return Promise.resolve().then(() => {});
  };

  test('Spielende zeigt Punkte, Bestwert und Neustart, auch ohne Eintrag', () => {
    const { again, enter } = over([], 42);
    expect(root.textContent).toContain('42');
    expect(root.textContent).toContain('Bestwert: 50');
    click('[data-action="again"]');
    expect(again).toHaveBeenCalledOnce();
    expect(enter).not.toHaveBeenCalled();
  });

  test('nach dem Ende lässt sich die Stufe wechseln', () => {
    const { again, change } = over([], 42);
    click('[data-action="change"]');
    expect(change).toHaveBeenCalledOnce();
    expect(again).not.toHaveBeenCalled();
  });

  test('eine gute Partie lässt sich mit dem gemerkten Namen eintragen und ist dann hervorgehoben', async () => {
    const { again, enter } = over([entry('Ben', 30)], 42, 'Mia');
    expect(root.textContent).toContain('Platz 1');
    expect(root.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe('Mia');
    await submit('  Mia   M ');
    expect(enter).toHaveBeenCalledExactlyOnceWith('Mia M');
    expect(root.querySelector('form')).toBeNull();
    expect(rows()).toEqual(['1 Mia M 42 4 25.12.26', '2 Ben 30 4 25.12.26']);
    expect(root.querySelector('.board .own')!.textContent).toContain('Mia M');
    expect(again).not.toHaveBeenCalled();
  });

  test('ohne Namen wird nichts eingetragen', async () => {
    const { enter } = over([], 42);
    await submit('   ');
    expect(enter).not.toHaveBeenCalled();
    expect(root.querySelector('form')).not.toBeNull();
  });

  test('ausserhalb der Top 10 erscheint gleich die Liste', () => {
    over(Array.from({ length: 10 }, (_, i) => entry(`P${i}`, 100 - i)), 42);
    expect(root.querySelector('form')).toBeNull();
    expect(rows()).toHaveLength(10);
    expect(root.querySelector('.board .own')).toBeNull();
  });

  test('Namen sind reiner Text, alte Bestwerte haben weder Woche noch Datum', () => {
    const close = vi.fn();
    const normal = [entry('<img src=x>', 9), { name: 'Bisher', score: 5, week: null, at: null }];
    showBoard(root, { normal, rushhour: [] }, 'normal', close);
    expect(root.querySelector('img')).toBeNull();
    expect(rows()).toEqual(['1 <img src=x> 9 4 25.12.26', '2 Bisher 5 – –']);
    click('[data-action="close"]');
    expect(close).toHaveBeenCalledOnce();
    expect(root.querySelector('.dialog')).toBeNull();
  });

  test('jede Stufe hat ihre eigene Liste, Umschalten schliesst nicht', () => {
    showBoard(root, { normal: [entry('Mia', 9)], rushhour: [entry('Ben', 7)] }, 'rushhour', () => {});
    expect(rows()).toEqual(['1 Ben 7 4 25.12.26']);
    click('[data-tab="normal"]');
    expect(rows()).toEqual(['1 Mia 9 4 25.12.26']);
    expect(root.querySelector('[data-tab="normal"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  test('leere Liste erklärt sich', () => {
    showBoard(root, { normal: [], rushhour: [] }, 'normal', () => {});
    expect(root.querySelector('.board')).toBeNull();
    expect(root.textContent).toContain('Noch keine Einträge');
  });
});

test('Ablehnung zeigt Text für jeden Grund', () => {
  const reasons: Reason[] = [
    'noStock', 'notJunction', 'badArms', 'unreachable', 'blocked', 'occupied', 'notYours', 'notNow', 'noPatrol', 'alreadyThere', 'selfRegulated',
  ];
  for (const r of reasons) {
    showToast(root, REASON_TEXT[r]);
    expect(root.querySelector('.toast')!.textContent).toBe(REASON_TEXT[r]);
    expect(REASON_TEXT[r].length).toBeGreaterThan(10);
  }
  expect(root.querySelectorAll('.toast')).toHaveLength(1);
  hideToast(root);
  expect(root.querySelector('.toast.visible')).toBeNull();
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
  const on = { pause: vi.fn(), speed: vi.fn(), tool: vi.fn(), overview: vi.fn(), board: vi.fn() };
  const hud = new Hud(root, on);
  game.score = 17;
  hud.update(game, { best: 99, paused: false, speed: 1, tool: null, zoomed: false });
  expect(root.querySelector('[data-hud="score"]')!.textContent).toBe('17');
  expect(root.querySelector('[data-hud="best"]')!.textContent).toBe('99');
  expect(root.querySelector('[data-stock="signal"]')!.textContent).toContain('1');
  expect(root.querySelector('[data-stock="patrol"]')!.textContent).toBe('1');
  expect(root.querySelector('[data-hud="week"]')!.textContent).toBe('Woche 1');
  click('[data-action="board"]');
  expect(on.board).toHaveBeenCalledOnce();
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

test('HUD nennt die Rushhour', () => {
  const on = { pause: vi.fn(), speed: vi.fn(), tool: vi.fn(), overview: vi.fn(), board: vi.fn() };
  new Hud(root, on).update(new Game(1, 'rushhour'), { best: 0, paused: false, speed: 1, tool: null, zoomed: false });
  expect(root.querySelector('[data-hud="week"]')!.textContent).toBe('Rushhour, Woche 1');
});
