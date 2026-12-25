import { describe, expect, test } from 'vitest';
import { GOAL_WEEKS, PIN_LIMIT, STAR_ORDERS } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { offerOrder, type Order, type OrderGoal, progressOf, type WeekStats } from '../src/sim/orders';
import { createRng } from '../src/sim/rng';
import type { Level } from '../src/sim/types';
import { junctionsOf, playCalm } from './helpers/play';

const stats = (over: Partial<WeekStats> = {}): WeekStats => ({
  destinations: [{ color: 'red', pins: 0 }, { color: 'blue', pins: 0 }],
  longestWait: 0,
  patrols: 0,
  accidents: 0,
  ...over,
});

/** Spielt bis zum Ende der Woche, ohne dass die Stadt am Stau scheitert. */
function finishWeek(g: Game): void {
  while (g.status === 'running') {
    for (const d of g.destinations) d.overflow = 0;
    g.step();
  }
}
function playTo(g: Game, week: number): void {
  for (;;) {
    finishWeek(g);
    if (g.week >= week) return;
    g.chooseReward(0);
  }
}

describe('Stadt schaffen', () => {
  test('nach der letzten Woche ist sie geschafft, vorher nicht', () => {
    const g = new Game(1);
    playTo(g, GOAL_WEEKS - 1);
    expect([g.week, g.stars]).toEqual([GOAL_WEEKS - 1, 0]);
    g.chooseReward(0);
    playTo(g, GOAL_WEEKS);
    expect(g.status).toBe('reward');
    expect(g.stars).toBeGreaterThanOrEqual(1);
  });

  test('danach geht es weiter, die Sterne bleiben', () => {
    const g = new Game(1);
    playTo(g, GOAL_WEEKS);
    const { stars } = g;
    for (const d of g.destinations) d.pins = 40;
    g.chooseReward(0);
    expect(g.status).toBe('running');
    finishWeek(g);
    expect([g.week, g.stars]).toEqual([GOAL_WEEKS + 1, stars]);
  });

  test('je ein Stern fürs Schaffen, ohne überfüllte Leiste und für genug Aufträge', () => {
    const g = new Game(1);
    expect(g.starsNow).toBe(2);
    g.ordersDone = STAR_ORDERS;
    expect(g.starsNow).toBe(3);
    g.destinations[0]!.pins = PIN_LIMIT;
    g.step();
    expect(g.starsNow).toBe(3);
    g.destinations[0]!.pins = PIN_LIMIT + 2;
    g.step();
    g.destinations[0]!.pins = 0;
    g.step();
    expect(g.starsNow).toBe(2);
    g.ordersDone--;
    expect(g.starsNow).toBe(1);
  });

  test('der Auftrag der letzten Woche zählt noch mit', () => {
    const g = new Game(1);
    playTo(g, GOAL_WEEKS - 1);
    g.chooseReward(0);
    g.neverFull = true;
    g.ordersDone = STAR_ORDERS - 1;
    g.order = { goal: { kind: 'noPatrol' }, bonus: { road: 1 }, state: 'open' };
    finishWeek(g);
    expect(g.ordersDone).toBe(STAR_ORDERS);
    expect(g.stars).toBe(g.neverFull ? 3 : 2);
  });
});

describe('Auswahl des Auftrags', () => {
  const offers = (week: number, s: WeekStats, rushhour = false, n = 200) => {
    const rng = createRng(3);
    return Array.from({ length: n }, () => offerOrder(rng, week, s, rushhour, null).goal);
  };
  const kinds = (goals: OrderGoal[]) => new Set(goals.map((g) => g.kind));

  test('alle Arten kommen vor, Unfälle nur in der Rushhour', () => {
    expect(kinds(offers(2, stats()))).toEqual(new Set(['calm', 'calmAll', 'patience', 'noPatrol']));
    expect(kinds(offers(2, stats(), true))).toEqual(new Set(['calm', 'calmAll', 'patience', 'noPatrol', 'noAccident']));
  });

  test('nur, was zu Beginn der Woche noch zu schaffen ist', () => {
    const jam = stats({ destinations: [{ color: 'red', pins: PIN_LIMIT }, { color: 'blue', pins: 0 }], longestWait: 30 });
    for (const week of [2, 5, 9, 40]) {
      const goals = offers(week, jam);
      expect(kinds(goals)).toEqual(new Set(['calm', 'noPatrol']));
      for (const g of goals) if (g.kind === 'calm') expect(g.color).toBe('blue');
    }
  });

  test('auch wenn alles stockt, gibt es immer einen neuen', () => {
    const jam = stats({ destinations: [{ color: 'red', pins: 30 }], longestWait: 90 });
    expect(offerOrder(createRng(1), 5, jam, false, 'patience').goal.kind).toBe('noPatrol');
    expect(offerOrder(createRng(1), 5, jam, false, 'noPatrol').goal.kind).toBe('noPatrol');
  });

  test('sonst nicht zweimal dieselbe Art hintereinander', () => {
    const rng = createRng(5);
    let last = offerOrder(rng, 2, stats(), false, null);
    for (let week = 3; week < 100; week++) {
      const next = offerOrder(rng, week, stats(), false, last.goal.kind);
      expect(next.goal.kind).not.toBe(last.goal.kind);
      last = next;
    }
  });

  test('mit den Wochen dürfen mehr warten, aber nie so viele, dass eine Leiste überläuft', () => {
    const limits = [2, 5, 8, 60].map((w) => offers(w, stats()).flatMap((g) => (g.kind === 'calm' ? [g.limit] : []))[0]);
    expect(limits).toEqual([2, 4, 5, PIN_LIMIT]);
    const all = [2, 5, 8, 60].map((w) => offers(w, stats()).flatMap((g) => (g.kind === 'calmAll' ? [g.limit] : []))[0]);
    expect(all).toEqual([3, 4, 7, PIN_LIMIT]);
  });

  test('jeder Auftrag bringt etwas ein', () => {
    const rng = createRng(7);
    for (let i = 0; i < 50; i++) expect(Object.values(offerOrder(rng, 3, stats(), false, null).bonus)[0]).toBeGreaterThan(0);
  });
});

describe('Stand des Auftrags', () => {
  test.each<[string, OrderGoal, Partial<WeekStats>, { now: number; limit: number }]>([
    ['nur Ziele der Farbe, das vollste zählt', { kind: 'calm', color: 'red', limit: 6 }, { destinations: [{ color: 'red', pins: 1 }, { color: 'red', pins: 7 }, { color: 'blue', pins: 9 }] }, { now: 7, limit: 6 }],
    ['alle Ziele', { kind: 'calmAll', limit: 4 }, { destinations: [{ color: 'red', pins: 1 }, { color: 'blue', pins: 3 }] }, { now: 3, limit: 4 }],
    ['das Auto, das am längsten steht', { kind: 'patience', limit: 6 }, { longestWait: 4.5 }, { now: 4.5, limit: 6 }],
    ['Streifen', { kind: 'noPatrol' }, { patrols: 1 }, { now: 1, limit: 0 }],
    ['Unfälle', { kind: 'noAccident' }, { accidents: 0 }, { now: 0, limit: 0 }],
  ])('%s', (_name, goal, over, expected) => expect(progressOf(goal, stats(over))).toEqual(expected));
});

describe('Auftrag im Spiel', () => {
  const inWeek2 = (goal: OrderGoal, level: Level = 'normal') => {
    const g = new Game(2, level);
    finishWeek(g);
    g.chooseReward(0);
    const order: Order = { goal, bonus: { roundabout: 1 }, state: 'open' };
    g.order = order;
    return { g, order };
  };

  test('ab Woche 2, angekündigt am Ende der Woche davor', () => {
    const g = new Game(2);
    expect(g.order).toBeNull();
    finishWeek(g);
    const next = g.nextOrder!;
    expect(next.state).toBe('open');
    g.chooseReward(0);
    expect(g.order).toBe(next);
    expect(g.nextOrder).toBeNull();
  });

  test('geschafft ist er am Ende der Woche und bringt genau einmal Material', () => {
    const { g, order } = inWeek2({ kind: 'noPatrol' });
    const before = g.inventory.roundabout;
    for (let i = 0; i < 100; i++) g.step();
    expect(order.state).toBe('open');
    finishWeek(g);
    expect([order.state, g.ordersDone, g.inventory.roundabout]).toEqual(['done', 1, before + 1]);
    g.step();
    expect(g.inventory.roundabout).toBe(before + 1);
  });

  test('verpasst bleibt verpasst und kostet nichts', () => {
    const { g, order } = inWeek2({ kind: 'calmAll', limit: 8 });
    const before = { ...g.inventory };
    g.destinations[0]!.pins = 9;
    g.step();
    expect(order.state).toBe('failed');
    g.destinations[0]!.pins = 0;
    finishWeek(g);
    expect([order.state, g.ordersDone]).toEqual(['failed', 0]);
    expect(g.inventory).toEqual(before);
  });

  test('eine Streife bricht den Auftrag ohne Polizei', () => {
    const { g, order } = inWeek2({ kind: 'noPatrol' });
    expect(g.sendPatrol(junctionsOf(g)[0]!)).toEqual({ ok: true });
    g.step();
    expect(order.state).toBe('failed');
  });

  test('Streifen und Unfälle der Woche davor zählen nicht', () => {
    const g = new Game(2, 'rushhour');
    while (g.time < 30) g.step();
    g.sendPatrol(junctionsOf(g)[0]!);
    g.accidents.count = 3;
    finishWeek(g);
    expect(g.weekStats).toMatchObject({ patrols: 0, accidents: 0 });
  });

  test('ein langsam gewordener Verkehr fällt auf', () => {
    const { g, order } = inWeek2({ kind: 'patience', limit: 6 });
    g.traffic.cars[0]!.waitedS = 50;
    expect(g.weekStats.longestWait).toBe(50);
    g.traffic.cars[0]!.waitedS = 0;
    g.step();
    expect(order.state).toBe('open');
  });

  test('Aufträge ändern nichts am Wachstum der Stadt', () => {
    const run = (state: Order['state']) => {
      const { g, order } = inWeek2({ kind: 'noPatrol' });
      order.state = state;
      playTo(g, 4);
      return JSON.stringify(g.buildings);
    };
    expect(run('open')).toBe(run('failed'));
  });
});

test('jeder Unfall wird gezählt', () => {
  const g = new Game(3, 'rushhour');
  let seen = 0;
  let active = 0;
  playCalm(g, 480, () => {
    const now = g.accidents.active.size;
    if (now > active) seen += now - active;
    active = now;
  });
  expect(seen).toBeGreaterThan(0);
  expect(g.accidents.count).toBeGreaterThanOrEqual(seen);
});
