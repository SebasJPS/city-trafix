import { CAR_LEN } from '../sim/config';
import { DX, DY, laneDir, laneFrom, laneTo, type Network, nodeX, nodeY, opposite } from '../sim/network';
import type { Car } from '../sim/traffic';
import type { Dir, LaneId, NodeId, Track } from '../sim/types';

/** Abstand der Fahrspur von der Strassenmitte. */
export const LANE_OFFSET = 0.14;

export interface Point {
  x: number;
  y: number;
}

export const centerOf = (n: NodeId): Point => ({ x: nodeX(n) + 0.5, y: nodeY(n) + 0.5 });

/** Rechte Seite einer Fahrtrichtung, y zeigt nach unten. */
export const rightOf = (d: Dir): Point => ({ x: -DY[d], y: DX[d] });

/** Seitlicher Abstand der Fahrspuren 0 (rechts) und 1 (links) auf breiten Strassen */
const WIDE_OFFSET = [0.33, 0.12] as const;
/** Fahrkreis in der Mitte eines Kreisels */
const CIRCLE_R = 0.27;
/** So lange fährt ein Linksabbieger auf breiten Kreuzungen noch geradeaus. */
const LEFT_BEND = 0.15;

/** Eine Fahrspur einer Strecke */
interface TrackRef {
  lane: LaneId;
  track: Track;
}

const offsetOf = (net: Network, { lane, track }: TrackRef): number =>
  net.isWide(lane) ? WIDE_OFFSET[track] : LANE_OFFSET;

function onTrack(net: Network, at: TrackRef, pos: number): Point {
  const c = centerOf(laneFrom(at.lane));
  const d = laneDir(at.lane);
  const r = rightOf(d);
  const side = offsetOf(net, at);
  return { x: c.x + DX[d] * pos + r.x * side, y: c.y + DY[d] * pos + r.y * side };
}

/** So weit vor und hinter der Feldmitte beginnt und endet der Weg über ein Feld. */
const before = (net: Network, l: LaneId) => net.reach(laneTo(l), opposite(laneDir(l)));
const after = (net: Network, l: LaneId) => net.reach(laneFrom(l), laneDir(l));

/** Punkt auf dem Weg über ein Feld, t läuft von 0 bis 1. */
function across(net: Network, into: TrackRef, out: TrackRef, t: number, roundabout: boolean): Point {
  const a = onTrack(net, into, 1 - before(net, into.lane));
  const b = onTrack(net, out, after(net, out.lane));
  const c = centerOf(laneTo(into.lane));
  if (roundabout) {
    const from = Math.atan2(a.y - c.y, a.x - c.x);
    const to = Math.atan2(b.y - c.y, b.x - c.x);
    // Gegen den Uhrzeigersinn, auf dem Bildschirm also mit fallendem Winkel.
    const sweep = (from - to + 2 * Math.PI) % (2 * Math.PI);
    const end = t < 0.5 ? a : b;
    const outer = Math.hypot(end.x - c.x, end.y - c.y);
    const radius = CIRCLE_R + (outer - CIRCLE_R) * (1 - 2 * t) ** 2;
    const angle = from - sweep * t;
    return { x: c.x + Math.cos(angle) * radius, y: c.y + Math.sin(angle) * radius };
  }
  const [d1, d2] = [laneDir(into.lane), laneDir(out.lane)];
  if ((d2 - d1 + 4) % 4 === 3 && net.isWide(into.lane) && net.isWide(out.lane)) {
    // Linksabbieger auf breiten Kreuzungen fahren voreinander durch, nicht umeinander herum.
    const bend = (from: number, p: number, q: number, to: number) =>
      from * (1 - t) ** 3 + 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + to * t ** 3;
    return {
      x: bend(a.x, a.x + DX[d1] * LEFT_BEND, b.x - DX[d2] * LEFT_BEND, b.x),
      y: bend(a.y, a.y + DY[d1] * LEFT_BEND, b.y - DY[d2] * LEFT_BEND, b.y),
    };
  }
  const [r1, r2] = [rightOf(d1), rightOf(d2)];
  const [s1, s2] = [offsetOf(net, into), offsetOf(net, out)];
  const corner =
    d1 === d2
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      : { x: c.x + r1.x * s1 + r2.x * s2, y: c.y + r1.y * s1 + r2.y * s2 };
  const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
  return { x: a.x * u + corner.x * v + b.x * w, y: a.y * u + corner.y * v + b.y * w };
}

/** Punkt auf der Route, `back` Felder hinter der Front. */
function pointBehind(net: Network, car: Car, back: number): Point {
  let leg = car.leg;
  let pos = car.pos - back;
  let track = car.track;
  if (pos < 0 && leg > 0) {
    leg--;
    pos += 1;
    track = car.prevTrack;
  }
  const here = { lane: car.route[leg]!, track };
  const roundabout = car.grantedBy?.kind === 'roundabout';
  const node = laneTo(here.lane);
  const next = car.route[leg + 1];
  if (next !== undefined && pos > 1 - before(net, here.lane)) {
    const crosses = leg < car.leg ? car.track : car.granted === node ? car.nextTrack : track;
    const span = before(net, here.lane) + after(net, next);
    const t = (pos - 1 + before(net, here.lane)) / span;
    return across(net, here, { lane: next, track: crosses }, t, roundabout && car.granted === node);
  }
  const prev = car.route[leg - 1];
  if (prev !== undefined && pos < after(net, here.lane)) {
    const from = { lane: prev, track: leg === car.leg ? car.prevTrack : track };
    const t = (pos + before(net, prev)) / (before(net, prev) + after(net, here.lane));
    return across(net, from, here, t, roundabout && car.granted === laneFrom(here.lane));
  }
  return onTrack(net, here, pos);
}

/**
 * Mitte und Fahrtrichtung eines Autos in Weltkoordinaten. `lag` sind Sekunden vor dem
 * letzten Schritt und glätten die Bewegung zwischen zwei Schritten.
 */
export function carPose(net: Network, car: Car, lag = 0): Point & { angle: number } {
  const behind = car.speed * lag;
  const front = pointBehind(net, car, behind);
  const rear = pointBehind(net, car, behind + CAR_LEN);
  return {
    x: (front.x + rear.x) / 2,
    y: (front.y + rear.y) / 2,
    angle: Math.atan2(front.y - rear.y, front.x - rear.x),
  };
}
