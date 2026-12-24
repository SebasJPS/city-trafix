import {
  CAR_SPEED,
  GREEN_HOLD,
  PRIORITY_SPEED,
  RIGHT_OF_WAY_SPEED,
  ROUNDABOUT_SPEED,
  SIGNAL_CLEAR,
  STOP_HOLD,
  STOP_SPEED,
} from './config';
import type { Network } from './network';
import type { Control, Dir, Movement, NodeId } from './types';

export interface Candidate {
  movement: Movement;
  waitedS: number;
  stoppedS: number;
}

type Signal = Extract<Control, { kind: 'signal' }>;

const NORTH_SOUTH: readonly Dir[] = [0, 2];
const EAST_WEST: readonly Dir[] = [1, 3];

const same = (a: Movement, b: Movement) => a.from === b.from && a.to === b.to;

/**
 * Rechtsverkehr: Einfahrt von Arm d liegt auf Punkt 2d eines Kreises mit acht Punkten,
 * die Ausfahrt auf 2d + 1. Wege kreuzen sich, wenn sich ihre Sehnen kreuzen.
 */
function chordsCross(a: Movement, b: Movement): boolean {
  const lo = Math.min(2 * a.from, 2 * a.to + 1);
  const hi = Math.max(2 * a.from, 2 * a.to + 1);
  const within = (p: number) => p > lo && p < hi;
  return within(2 * b.from) !== within(2 * b.to + 1);
}

/** Belegte Viertel im Kreisel als Bitmaske, Fahrt gegen den Uhrzeigersinn. */
function quarters(m: Movement): number {
  let mask = 0;
  for (let i = 0; i < (m.from - m.to + 4) % 4; i++) mask |= 1 << ((m.from - i + 4) % 4);
  return mask;
}

export function conflicts(c: Control, a: Movement, b: Movement): boolean {
  if (same(a, b)) return false;
  if (c.kind === 'roundabout') return (quarters(a) & quarters(b)) !== 0;
  return a.from === b.from || a.to === b.to || chordsCross(a, b);
}

const isLeftTurn = (m: Movement) => m.to === (m.from + 1) % 4;
const comesFromRight = (me: Movement, other: Movement) => other.from === (me.from + 3) % 4;
const leftTurnYields = (me: Movement, other: Movement) =>
  other.from === (me.from + 2) % 4 && isLeftTurn(me) && !isLeftTurn(other);

/** Arme, die allen übrigen Vortritt geben. */
function isMinor(c: Control, arm: Dir): boolean {
  switch (c.kind) {
    case 'rightOfWay':
      return c.stops.includes(arm);
    case 'priority':
      return !c.main.includes(arm);
    case 'driveway':
      return c.minor.includes(arm);
    default:
      return false;
  }
}

export function yieldsTo(c: Control, me: Movement, other: Movement): boolean {
  if (c.kind === 'roundabout') return false;
  if (c.kind === 'signal') return leftTurnYields(me, other);
  const mine = isMinor(c, me.from);
  if (mine !== isMinor(c, other.from)) return mine;
  return comesFromRight(me, other) || leftTurnYields(me, other);
}

export function signalShows(c: Signal, time: number, from: Dir): 'green' | 'yellow' | 'red' {
  const [first, second] = c.green;
  const t = (time - c.since) % (first + second + 2 * SIGNAL_CLEAR);
  const start = from % 2 === 0 ? 0 : first + SIGNAL_CLEAR;
  const end = start + (from % 2 === 0 ? first : second);
  if (t >= start && t < end) return 'green';
  return t >= end && t < end + SIGNAL_CLEAR ? 'yellow' : 'red';
}

/** Beendet ein Grün vorzeitig, wenn dort niemand kommt und auf der anderen Seite jemand wartet. */
export function shortenGreen(c: Signal, time: number, busy: (arm: Dir) => boolean): Signal {
  const [first, second] = c.green;
  const t = (time - c.since) % (first + second + 2 * SIGNAL_CLEAR);
  const phase = t < first + SIGNAL_CLEAR ? 0 : 1;
  const shown = phase === 0 ? t : t - first - SIGNAL_CLEAR;
  const left = c.green[phase] - shown;
  if (shown < GREEN_HOLD || left <= 0) return c;
  const [own, other] = phase === 0 ? [NORTH_SOUTH, EAST_WEST] : [EAST_WEST, NORTH_SOUTH];
  if (own.some(busy) || !other.some(busy)) return c;
  return { ...c, since: c.since - left };
}

const waitsLonger = (a: Candidate, b: Candidate) =>
  a.waitedS > b.waitedS || (a.waitedS === b.waitedS && a.movement.from < b.movement.from);

/** Darf `me` jetzt einfahren? `inside` sind Fahrten, die gerade auf der Kreuzung sind. */
export function mayEnter(
  c: Control,
  me: Candidate,
  others: readonly Candidate[],
  inside: readonly Movement[],
  time: number,
): boolean {
  const blocked = (m: Movement) =>
    inside.some((i) => (c.kind === 'rightOfWay' ? !same(i, m) : conflicts(c, i, m)));
  if (blocked(me.movement)) return false;
  if (c.kind === 'rightOfWay' && isMinor(c, me.movement.from) && me.stoppedS < STOP_HOLD) return false;

  let rivals = others;
  if (c.kind === 'signal') {
    const green = (m: Movement) => signalShows(c, time, m.from) === 'green';
    if (!green(me.movement)) return false;
    rivals = others.filter((o) => green(o.movement));
  } else if (c.kind === 'roundabout') {
    // Wer selbst noch nicht hineinkommt, hält niemanden auf.
    rivals = others.filter((o) => !blocked(o.movement));
    return !rivals.some((o) => conflicts(c, me.movement, o.movement) && waitsLonger(o, me));
  }

  const all = [me, ...rivals];
  const isFree = (x: Candidate) =>
    !all.some((o) => o !== x && conflicts(c, x.movement, o.movement) && yieldsTo(c, x.movement, o.movement));
  if (isFree(me)) return true;
  if (all.some(isFree)) return false;
  return all.every((o) => o === me || waitsLonger(me, o));
}

/** Tempo über die Kreuzung in Feldern pro Sekunde. */
export function entrySpeed(c: Control): number {
  switch (c.kind) {
    case 'rightOfWay':
      return c.stops.length > 0 ? STOP_SPEED : RIGHT_OF_WAY_SPEED;
    case 'priority':
      return PRIORITY_SPEED;
    case 'roundabout':
      return ROUNDABOUT_SPEED;
    default:
      return CAR_SPEED;
  }
}

/** Regel eines Felds ohne Eingriff: Zufahrten warten, sonst rechts vor links. */
export function defaultControl(net: Network, n: NodeId): Control {
  const minor = net.drivewayArms(n);
  return minor.length > 0 ? { kind: 'driveway', minor } : { kind: 'rightOfWay', stops: [] };
}
