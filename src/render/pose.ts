import { CAR_LEN, JUNCTION_R } from '../sim/config';
import { DX, DY, laneDir, laneFrom, laneTo, nodeX, nodeY } from '../sim/network';
import type { Car } from '../sim/traffic';
import type { Dir, LaneId, NodeId } from '../sim/types';

/** Abstand der Fahrspur von der Strassenmitte. */
export const LANE_OFFSET = 0.14;

export interface Point {
  x: number;
  y: number;
}

export const centerOf = (n: NodeId): Point => ({ x: nodeX(n) + 0.5, y: nodeY(n) + 0.5 });

/** Rechte Seite einer Fahrtrichtung, y zeigt nach unten. */
export const rightOf = (d: Dir): Point => ({ x: -DY[d], y: DX[d] });

function onLane(l: LaneId, pos: number): Point {
  const c = centerOf(laneFrom(l));
  const d = laneDir(l);
  const r = rightOf(d);
  return {
    x: c.x + DX[d] * pos + r.x * LANE_OFFSET,
    y: c.y + DY[d] * pos + r.y * LANE_OFFSET,
  };
}

/** Punkt auf dem Weg über ein Feld, t läuft von 0 bis 1. */
function across(into: LaneId, out: LaneId, t: number, roundabout: boolean): Point {
  const a = onLane(into, 1 - JUNCTION_R);
  const b = onLane(out, JUNCTION_R);
  const c = centerOf(laneTo(into));
  if (roundabout) {
    const from = Math.atan2(a.y - c.y, a.x - c.x);
    const to = Math.atan2(b.y - c.y, b.x - c.x);
    // Gegen den Uhrzeigersinn, auf dem Bildschirm also mit fallendem Winkel.
    const sweep = (from - to + 2 * Math.PI) % (2 * Math.PI);
    const radius = Math.hypot(a.x - c.x, a.y - c.y);
    const angle = from - sweep * t;
    return { x: c.x + Math.cos(angle) * radius, y: c.y + Math.sin(angle) * radius };
  }
  const [d1, d2] = [laneDir(into), laneDir(out)];
  const [r1, r2] = [rightOf(d1), rightOf(d2)];
  const corner =
    d1 === d2
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      : { x: c.x + (r1.x + r2.x) * LANE_OFFSET, y: c.y + (r1.y + r2.y) * LANE_OFFSET };
  const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
  return { x: a.x * u + corner.x * v + b.x * w, y: a.y * u + corner.y * v + b.y * w };
}

/** Punkt auf der Route, `back` Felder hinter der Front. */
function pointBehind(car: Car, back: number): Point {
  let leg = car.leg;
  let pos = car.pos - back;
  if (pos < 0 && leg > 0) {
    leg--;
    pos += 1;
  }
  const lane = car.route[leg]!;
  const prev = car.route[leg - 1];
  const next = car.route[leg + 1];
  const roundabout = car.grantedBy?.kind === 'roundabout';
  if (pos > 1 - JUNCTION_R && next !== undefined) {
    const here = roundabout && car.granted === laneTo(lane);
    return across(lane, next, (pos - 1 + JUNCTION_R) / (2 * JUNCTION_R), here);
  }
  if (pos < JUNCTION_R && prev !== undefined) {
    const here = roundabout && car.granted === laneFrom(lane);
    return across(prev, lane, (pos + JUNCTION_R) / (2 * JUNCTION_R), here);
  }
  return onLane(lane, pos);
}

/**
 * Mitte und Fahrtrichtung eines Autos in Weltkoordinaten. `lag` sind Sekunden vor dem
 * letzten Schritt und glätten die Bewegung zwischen zwei Schritten.
 */
export function carPose(car: Car, lag = 0): Point & { angle: number } {
  const behind = car.speed * lag;
  const front = pointBehind(car, behind);
  const rear = pointBehind(car, behind + CAR_LEN);
  return {
    x: (front.x + rear.x) / 2,
    y: (front.y + rear.y) / 2,
    angle: Math.atan2(front.y - rear.y, front.x - rear.x),
  };
}
