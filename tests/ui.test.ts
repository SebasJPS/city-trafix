// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Loop } from '../src/loop';
import { GOAL_WEEKS, POLICE_S, STAR_ORDERS } from '../src/sim/config';
import { Game, type Reason } from '../src/sim/game';
import { mainArms } from '../src/sim/junctions';
import { laneBetween, Network, nodeAt } from '../src/sim/network';
import type { Order, OrderGoal } from '../src/sim/orders';
import { showBoard, showGameOver, showReward, showStart, showWon } from '../src/ui/dialogs';
import { Hud } from '../src/ui/hud';
import type { Entered, Loaded } from '../src/ui/boards';
import type { Entry } from '../src/ui/leaderboard';
import { t } from '../src/ui/i18n';
import { JunctionPanel } from '../src/ui/junctionPanel';
import { hideToast, showToast } from '../src/ui/messages';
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

  test('nennt die Arme so, wie sie in der schrägen Stadt liegen', () => {
    openPanel();
    click('[data-option="stop"]');
    const names = ['oben rechts', 'unten rechts', 'unten links', 'oben links'];
    for (const arm of root.querySelectorAll('[data-arm]')) {
      expect(arm.getAttribute('aria-label')).toBe(`Stopp ${names[Number(arm.getAttribute('data-arm'))]}`);
    }
    click('[data-option="signal"]');
    const axes = [...root.querySelectorAll('.slider')].map((l) => l.querySelector('input')!.getAttribute('aria-label'));
    expect(axes).toEqual(['Grün oben rechts und unten links', 'Grün oben links und unten rechts']);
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

describe('Ziele', () => {
  const none = { normal: 0, rushhour: 0 } as const;

  test('beim Start steht das Ziel und auf der Karte die bisher besten Sterne', () => {
    showStart(root, { normal: 2, rushhour: 0 }, vi.fn());
    expect(root.textContent).toContain(`${GOAL_WEEKS} Wochen`);
    expect(root.querySelector('[data-level="normal"] .stars')!.getAttribute('aria-label')).toBe('2 von 3 Sternen');
    expect(root.querySelector('[data-level="rushhour"] .stars')).toBeNull();
    root.innerHTML = '';
    showStart(root, none, vi.fn());
    expect(root.querySelector('.stars')).toBeNull();
  });

  const order = (goal: OrderGoal, state: Order['state'] = 'open'): Order => ({ goal, bonus: { signal: 1 }, state });

  test('nach der Woche stehen der alte Auftrag mit Lohn und der neue da', () => {
    showReward(root, { week: 3, offer: [{ signal: 2 }, { oneWay: 4 }], order: order({ kind: 'noPatrol' }, 'done'), nextOrder: order({ kind: 'calm', color: 'red', limit: 4 }) }, vi.fn());
    expect(root.textContent).toContain('Auftrag geschafft');
    expect(root.textContent).toContain('1 Ampel');
    expect(root.textContent).toContain('Café: nie mehr als 4 Wartende');
  });

  test('ein verpasster Auftrag nennt keinen Lohn', () => {
    showReward(root, { week: 3, offer: [{ road: 2 }, { oneWay: 4 }], order: order({ kind: 'noPatrol' }, 'failed'), nextOrder: null }, vi.fn());
    expect(root.textContent).toContain('Auftrag verpasst');
    expect(root.textContent).not.toContain('Ampel');
  });

  test('geschafft: Sterne mit Begründung, dann weiterspielen oder aufhören', () => {
    const on = { more: vi.fn(), stop: vi.fn() };
    showWon(root, { stars: 2, neverFull: true, ordersDone: 4, score: 1200 }, on);
    expect(root.querySelector('.stars')!.getAttribute('aria-label')).toBe('2 von 3 Sternen');
    expect([...root.querySelectorAll('.reasons li')].map((li) => li.className)).toEqual(['yes', 'yes', 'no']);
    expect(root.textContent).toContain(`4 von ${STAR_ORDERS} Aufträgen`);
    click('[data-action="more"]');
    expect(on.more).toHaveBeenCalledOnce();
    expect(on.stop).not.toHaveBeenCalled();
    showWon(root, { stars: 1, neverFull: false, ordersDone: 0, score: 9 }, on);
    click('[data-action="stop"]');
    expect(on.stop).toHaveBeenCalledOnce();
  });

  test('wer nach dem Ziel aufhört, liest nichts von einem Kollaps', () => {
    const board = { loaded: new Promise<Loaded>(() => {}), name: '', enter: vi.fn() };
    showGameOver(root, { score: 42, best: 50, isRecord: false, week: 8, stars: 3, stopped: true }, board, { again: vi.fn(), change: vi.fn() });
    expect(root.querySelector('h2')!.textContent).toBe('Stadt geschafft');
    expect(root.textContent).not.toContain('kollaps');
    expect(root.querySelector('.stars')).not.toBeNull();
  });

  test('jede Woche bis zum Ziel hat einen Abschnitt, danach bleibt einer für die laufende', () => {
    const game = new Game(1);
    const hud = new Hud(root, { pause: vi.fn(), speed: vi.fn(), tool: vi.fn(), overview: vi.fn(), board: vi.fn() });
    const state = { best: 0, paused: false, speed: 1, tool: null, zoomed: false } as const;
    const fills = () => [...root.querySelectorAll<HTMLElement>('.weeks i')].map((i) => i.style.getPropertyValue('--fill'));
    vi.spyOn(game, 'weekProgress', 'get').mockReturnValue(0.5);
    game.week = 3;
    hud.update(game, state);
    expect(fills()).toEqual(['100%', '100%', '50%', '0%', '0%', '0%', '0%', '0%']);
    game.week = GOAL_WEEKS + 1;
    hud.update(game, state);
    expect(fills()).toEqual(['50%']);
  });

  test('der Auftrag steht mit seinem Stand unter den Schildern', () => {
    const game = new Game(1);
    const hud = new Hud(root, { pause: vi.fn(), speed: vi.fn(), tool: vi.fn(), overview: vi.fn(), board: vi.fn() });
    const state = { best: 0, paused: false, speed: 1, tool: null, zoomed: false } as const;
    const chip = root.querySelector<HTMLElement>('.order')!;
    hud.update(game, state);
    expect(chip.hidden).toBe(true);
    game.order = order({ kind: 'calm', color: 'red', limit: 4 });
    game.destinations[0]!.pins = 3;
    hud.update(game, state);
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toContain('Café: nie mehr als 4 Wartende');
    expect(chip.querySelector('b')!.textContent).toBe('3/4');
    game.order.state = 'failed';
    hud.update(game, state);
    expect(chip.className).toContain('failed');
    expect(chip.querySelector('b')!.textContent).toBe('verpasst');
    game.order = order({ kind: 'noPatrol' });
    hud.update(game, state);
    expect(chip.querySelector('b')!.textContent).toBe('');
  });
});

describe('Stufenwahl', () => {
  test.each(['normal', 'rushhour'] as const)('%s', (level) => {
    const start = vi.fn();
    showStart(root, { normal: 0, rushhour: 0 }, start);
    click(`[data-level="${level}"]`);
    expect(start).toHaveBeenCalledExactlyOnceWith(level);
    expect(root.querySelector('.dialog')).toBeNull();
  });
});

test('Belohnung bucht einmal bei schnellem Doppelklick', () => {
  const game = new Game(1);
  while (game.status === 'running') game.step();
  const picks: number[] = [];
  showReward(root, { week: game.week, offer: game.offer!, order: null, nextOrder: null }, (i) => {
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
  showReward(root, { week: 1, offer: [{ signal: 2 }, { oneWay: 4 }], order: null, nextOrder: null }, () => {});
  expect(document.activeElement).toBe(root.querySelector('.sheet'));
});

test('ein Dialog räumt den Hinweis weg, der seine Knöpfe verdecken würde', () => {
  showToast(root, 'Auftrag verpasst');
  showReward(root, { week: 1, offer: [{ signal: 2 }, { oneWay: 4 }], order: null, nextOrder: null }, () => {});
  expect(root.querySelector('.toast')!.classList.contains('visible')).toBe(false);
});

describe('Bestenliste', () => {
  const entry = (name: string, score: number): Entry => ({ name, score, week: 4, at: Date.UTC(2026, 11, 25, 12) });
  const rows = () => [...root.querySelectorAll('.board tbody tr')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
  const full = Array.from({ length: 10 }, (_, i) => entry(`P${i}`, 100 - i));
  const settle = () => new Promise((done) => setTimeout(done));
  const over = async (loaded: Loaded, score: number, name = '', result?: Entered) => {
    const again = vi.fn();
    const change = vi.fn();
    const enter = vi.fn(async (n: string): Promise<Entered> => result ?? { ok: true, entries: [entry(n, score), ...loaded.local], rank: 1, note: '' });
    showGameOver(root, { score, best: 50, isRecord: false, week: 3, stars: 0, stopped: false }, { loaded: Promise.resolve(loaded), name, enter }, { again, change });
    await settle();
    return { again, change, enter };
  };
  const offline = (local: Entry[] = []): Loaded => ({ online: null, local });
  const submit = (name: string) => {
    root.querySelector<HTMLInputElement>('input[name="name"]')!.value = name;
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return settle();
  };

  test('Spielende zeigt Punkte, Bestwert und Neustart sofort, auch wenn der Server hängt', () => {
    const again = vi.fn();
    const board = { loaded: new Promise<Loaded>(() => {}), name: '', enter: vi.fn() };
    showGameOver(root, { score: 42, best: 50, isRecord: false, week: 3, stars: 0, stopped: false }, board, { again, change: vi.fn() });
    expect(root.textContent).toContain('42');
    expect(root.textContent).toContain('Bestwert: 50');
    click('[data-action="again"]');
    expect(again).toHaveBeenCalledOnce();
    expect(board.enter).not.toHaveBeenCalled();
  });

  test('nach dem Ende lässt sich die Stufe wechseln', async () => {
    const { again, change } = await over(offline(), 42);
    click('[data-action="change"]');
    expect(change).toHaveBeenCalledOnce();
    expect(again).not.toHaveBeenCalled();
  });

  test('eine gute Partie lässt sich mit dem gemerkten Namen eintragen und ist dann hervorgehoben', async () => {
    const { again, enter } = await over(offline([entry('Ben', 30)]), 42, 'Mia');
    expect(root.textContent).toContain('Platz 1');
    expect(root.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe('Mia');
    await submit('  Mia   M ');
    expect(enter).toHaveBeenCalledExactlyOnceWith('Mia M');
    expect(root.querySelector('form')).toBeNull();
    expect(rows()).toEqual(['1 Mia M 42 4 25.12.26', '2 Ben 30 4 25.12.26']);
    expect(root.querySelector('.board .own')!.textContent).toContain('Mia M');
    expect(again).not.toHaveBeenCalled();
  });

  test('ein schneller zweiter Klick trägt nicht doppelt ein', async () => {
    const { enter } = await over(offline(), 42, 'Mia');
    void submit('Mia');
    await submit('Mia');
    expect(enter).toHaveBeenCalledOnce();
  });

  test('vor dem Eintrag in die gemeinsame Liste steht, dass alle ihn sehen', async () => {
    await over({ online: [entry('Ben', 90)], local: [] }, 42);
    expect(root.textContent).toContain('Platz 2 von allen');
    expect(root.querySelector('form')!.textContent).toContain('für alle sichtbar');
  });

  test('reicht es nur auf diesem Gerät, steht auch das da', async () => {
    await over({ online: full, local: [] }, 42);
    expect(root.textContent).toContain('Platz 1 auf diesem Gerät');
    expect(root.querySelector('form')!.textContent).not.toContain('für alle sichtbar');
  });

  test('ein vergebener Name lässt sich ändern', async () => {
    const { enter } = await over({ online: [], local: [] }, 42, 'Mia', { ok: false, message: 'Der Name ist vergeben.' });
    await submit('Mia');
    expect(root.querySelector('form [role="alert"]')!.textContent).toBe('Der Name ist vergeben.');
    await submit('Mia 2');
    expect(enter).toHaveBeenCalledTimes(2);
  });

  test('ein Hinweis zum Eintrag steht bei der Liste', async () => {
    await over({ online: [], local: [] }, 42, 'Mia', { ok: true, entries: [entry('Mia', 42)], rank: 1, note: 'Nur hier.' });
    await submit('Mia');
    expect(root.textContent).toContain('Nur hier.');
    expect(rows()).toHaveLength(1);
  });

  test('ohne Namen wird nichts eingetragen', async () => {
    const { enter } = await over(offline(), 42);
    await submit('   ');
    expect(enter).not.toHaveBeenCalled();
    expect(root.querySelector('form')).not.toBeNull();
  });

  test('ausserhalb beider Listen erscheint gleich die Liste', async () => {
    await over({ online: full, local: full }, 42);
    expect(root.querySelector('form')).toBeNull();
    expect(rows()).toHaveLength(10);
    expect(root.querySelector('.board .own')).toBeNull();
  });

  const show = async (normal: Loaded, rushhour: Loaded = offline(), level: 'normal' | 'rushhour' = 'normal') => {
    const close = vi.fn();
    showBoard(root, { normal: Promise.resolve(normal), rushhour: Promise.resolve(rushhour) }, level, close);
    await settle();
    return close;
  };

  test('Namen sind reiner Text, alte Bestwerte haben weder Woche noch Datum', async () => {
    const close = await show(offline([entry('<img src=x>', 9), { name: 'Bisher', score: 5, week: null, at: null }]));
    expect(root.querySelector('img')).toBeNull();
    expect(rows()).toEqual(['1 <img src=x> 9 4 25.12.26', '2 Bisher 5 – –']);
    click('[data-action="close"]');
    expect(close).toHaveBeenCalledOnce();
    expect(root.querySelector('.dialog')).toBeNull();
  });

  test('jede Stufe hat ihre eigene Liste, Umschalten schliesst nicht', async () => {
    await show(offline([entry('Mia', 9)]), offline([entry('Ben', 7)]), 'rushhour');
    expect(rows()).toEqual(['1 Ben 7 4 25.12.26']);
    click('[data-tab="normal"]');
    await settle();
    expect(rows()).toEqual(['1 Mia 9 4 25.12.26']);
    expect(root.querySelector('[data-tab="normal"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  test('zuerst die Liste von allen, die eigene ist einen Klick entfernt', async () => {
    await show({ online: [entry('Zoë', 80)], local: [entry('Mia', 9)] });
    expect(rows()).toEqual(['1 Zoë 80 4 25.12.26']);
    click('[data-tab="local"]');
    await settle();
    expect(rows()).toEqual(['1 Mia 9 4 25.12.26']);
  });

  test('ohne Verbindung gibt es nur die eigene Liste und einen Hinweis', async () => {
    await show(offline([entry('Mia', 9)]));
    expect(rows()).toHaveLength(1);
    expect(root.querySelector<HTMLElement>('[data-scope]')!.hidden).toBe(true);
    expect(root.textContent).toContain('Keine Verbindung');
  });

  test('gibt es gar keine gemeinsame Liste, fehlt auch der Hinweis', async () => {
    await show({ ...offline([entry('Mia', 9)]), localOnly: true });
    expect(rows()).toHaveLength(1);
    expect(root.querySelector<HTMLElement>('[data-scope]')!.hidden).toBe(true);
    expect(root.textContent).not.toContain('Verbindung');
  });

  test('leere Liste erklärt sich', async () => {
    await show(offline());
    expect(root.querySelector('.board')).toBeNull();
    expect(root.textContent).toContain('Noch keine Einträge');
  });
});

test('Ablehnung zeigt Text für jeden Grund', () => {
  const reasons: Reason[] = [
    'noStock', 'notJunction', 'badArms', 'unreachable', 'blocked', 'occupied', 'notYours', 'notNow', 'noPatrol', 'alreadyThere', 'selfRegulated',
  ];
  for (const r of reasons) {
    showToast(root, t().reason[r]);
    expect(root.querySelector('.toast')!.textContent).toBe(t().reason[r]);
    expect(t().reason[r].length).toBeGreaterThan(10);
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
  expect(root.querySelector('[data-hud="week"]')!.textContent).toBe('Woche 1 von 8');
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
  expect(root.querySelector('[data-hud="week"]')!.textContent).toBe('Rushhour, Woche 1 von 8');
  const later = new Game(1);
  later.week = 9;
  new Hud(root, on).update(later, { best: 0, paused: false, speed: 1, tool: null, zoomed: false });
  expect([...root.querySelectorAll('[data-hud="week"]')].at(-1)!.textContent).toBe('Woche 9');
});
