import { describe, expect, test } from 'vitest';
import { SIGNAL_CLEAR } from '../src/sim/config';
import { type Candidate, conflicts, entrySpeed, mayEnter, shortenGreen, signalShows, yieldsTo } from '../src/sim/junctions';
import type { Control, Dir, Movement } from '../src/sim/types';

const NAMES = 'NOSW';
/** 'NS' = von Norden kommend nach Süden */
const m = (s: string): Movement => ({
  from: NAMES.indexOf(s[0]!) as Dir,
  to: NAMES.indexOf(s[1]!) as Dir,
});
const cand = (s: string, waitedS = 0, stoppedS = 0): Candidate => ({ movement: m(s), waitedS, stoppedS });

const right: Control = { kind: 'rightOfWay', stops: [] };
const priority: Control = { kind: 'priority', main: [0, 2] };
const signal = { kind: 'signal', green: [5, 3], since: 0 } as const satisfies Control;
const signalControl: Control = { kind: 'signal', green: [5, 3], since: 0 };
const roundabout: Control = { kind: 'roundabout' };
const driveway: Control = { kind: 'driveway', minor: [1] };

describe('conflicts', () => {
  test.each([
    ['NS', 'SN', false],
    ['NS', 'OW', true],
    ['NO', 'SN', true],
    ['NO', 'SW', false],
    ['NW', 'SW', true],
    ['NS', 'NW', true],
    ['NS', 'NS', false],
  ])('%s gegen %s: %s', (a, b, expected) => {
    expect(conflicts(right, m(a), m(b))).toBe(expected);
    expect(conflicts(right, m(b), m(a))).toBe(expected);
  });

  test('Kreisel', () => {
    expect(conflicts(roundabout, m('NS'), m('SN'))).toBe(false);
    expect(conflicts(roundabout, m('NS'), m('WO'))).toBe(true);
    const rights = ['NW', 'WS', 'SO', 'ON'];
    for (const a of rights) {
      for (const b of rights) expect(conflicts(roundabout, m(a), m(b))).toBe(false);
    }
  });
});

test('rechts hat Vortritt', () => {
  expect(yieldsTo(right, m('NS'), m('WO'))).toBe(true);
  expect(yieldsTo(right, m('WO'), m('NS'))).toBe(false);
  expect(mayEnter(right, cand('NS'), [cand('WO')], [], 0)).toBe(false);
  expect(mayEnter(right, cand('WO'), [cand('NS')], [], 0)).toBe(true);
});

test('rechts vor links lässt nur eine Bewegung gleichzeitig zu', () => {
  expect(mayEnter(right, cand('SN'), [], [m('NS')], 0)).toBe(false);
  expect(mayEnter(right, cand('NS'), [], [m('NS')], 0)).toBe(true);
  expect(mayEnter(priority, cand('SN'), [], [m('NS')], 0)).toBe(true);
});

test.each([
  ['rechts vor links', right],
  ['Vorfahrt', priority],
  ['Ampel', signalControl],
  ['Zufahrt', driveway],
])('Linksabbieger wartet auf Gegenverkehr: %s', (_name, c) => {
  expect(mayEnter(c, cand('NO'), [cand('SN')], [], 1)).toBe(false);
  expect(mayEnter(c, cand('SN'), [cand('NO')], [], 1)).toBe(true);
});

test('Stopp hält 0.5 s und lässt alle anderen vor', () => {
  const c: Control = { kind: 'rightOfWay', stops: [3] };
  expect(mayEnter(c, cand('WO', 0.4, 0.4), [], [], 0)).toBe(false);
  expect(mayEnter(c, cand('WO', 0.5, 0.5), [], [], 0)).toBe(true);
  expect(mayEnter(c, cand('WO', 9, 9), [cand('NS')], [], 0)).toBe(false);
  expect(mayEnter(c, cand('NS'), [cand('WO', 9, 9)], [], 0)).toBe(true);
});

test('Vorfahrt: Nebenarm wartet auf Hauptarm', () => {
  expect(mayEnter(priority, cand('WO', 20), [cand('SN')], [], 0)).toBe(false);
  expect(mayEnter(priority, cand('SN'), [cand('WO', 20)], [], 0)).toBe(true);
  expect(mayEnter(priority, cand('WO'), [], [], 0)).toBe(true);
});

test('Zufahrt wartet auf die Strasse', () => {
  expect(mayEnter(driveway, cand('ON'), [cand('SN')], [], 0)).toBe(false);
  expect(mayEnter(driveway, cand('SN'), [cand('ON', 9)], [], 0)).toBe(true);
});

test('besetzte Kreuzung sperrt Bewegungen im Konflikt', () => {
  for (const c of [right, priority, signalControl, roundabout, driveway]) {
    expect(mayEnter(c, cand('NS'), [], [m('WO')], 1)).toBe(false);
  }
});

test('Ampelzyklus', () => {
  expect(signalShows(signal, 4.9, 0)).toBe('green');
  expect(signalShows(signal, 5.2, 0)).toBe('yellow');
  expect(signalShows(signal, 6.5, 0)).toBe('red');
  expect(signalShows(signal, 9.1, 0)).toBe('green');
  expect(signalShows(signal, 6.5, 1)).toBe('green');
  expect(signalShows(signal, 8.7, 1)).toBe('yellow');
  expect(mayEnter(signalControl, cand('WO'), [], [], 1)).toBe(false);
  expect(mayEnter(signalControl, cand('NS'), [], [], 5.2)).toBe(false);
});

test('Wartende bei Rot halten den Grünen nicht auf', () => {
  expect(mayEnter(signalControl, cand('NS'), [cand('WO', 30)], [], 1)).toBe(true);
});

test('Kreisel: bei gleichzeitiger Einfahrt fährt, wer länger wartet', () => {
  expect(mayEnter(roundabout, cand('NS', 2), [cand('WO', 1)], [], 0)).toBe(true);
  expect(mayEnter(roundabout, cand('WO', 1), [cand('NS', 2)], [], 0)).toBe(false);
});

test('vier Autos blockieren sich: nur das am längsten wartende fährt', () => {
  const all = [cand('NS', 1), cand('OW', 3), cand('SN', 2), cand('WO', 0)];
  const go = all.filter((c) => mayEnter(right, c, all.filter((o) => o !== c), [], 0));
  expect(go).toEqual([all[1]]);
  const tie = all.map((c) => ({ ...c, waitedS: 1 }));
  expect(tie.filter((c) => mayEnter(right, c, tie.filter((o) => o !== c), [], 0))).toEqual([tie[0]]);
});

test('Tempo auf der Kreuzung', () => {
  expect(entrySpeed(right)).toBe(0.45);
  expect(entrySpeed(roundabout)).toBe(1.2);
  expect(entrySpeed({ kind: 'rightOfWay', stops: [1] })).toBe(1);
  expect(entrySpeed(priority)).toBe(1.2);
  expect(entrySpeed(signalControl)).toBe(2);
});

describe('Ampel schaltet nach Bedarf', () => {
  const c = { kind: 'signal' as const, green: [5, 5] as [number, number], since: 0 };
  const only = (...arms: Dir[]) => (d: Dir) => arms.includes(d);

  test('bricht ein leeres Grün ab, wenn auf der anderen Seite jemand wartet', () => {
    const next = shortenGreen(c, 2, only(1));
    expect(signalShows(next, 2, 0)).toBe('yellow');
    expect(signalShows(next, 2 + SIGNAL_CLEAR + 0.01, 1)).toBe('green');
  });

  test('gilt auch für die zweite Phase', () => {
    const t = 5 + SIGNAL_CLEAR + 2;
    const next = shortenGreen(c, t, only(2));
    expect(signalShows(next, t, 1)).toBe('yellow');
    expect(signalShows(next, t + SIGNAL_CLEAR + 0.01, 0)).toBe('green');
  });

  test('ändert nichts, solange die grüne Seite fährt, niemand wartet oder das Grün ganz neu ist', () => {
    expect(shortenGreen(c, 2, only(0, 1))).toBe(c);
    expect(shortenGreen(c, 2, only())).toBe(c);
    expect(shortenGreen(c, 0.5, only(1))).toBe(c);
    expect(shortenGreen(c, 5 + SIGNAL_CLEAR / 2, only(1))).toBe(c); // schon gelb
  });
});
