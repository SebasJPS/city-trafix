import {
  ACCEL,
  APPROACH_POS,
  BRAKE,
  CAR_LEN,
  CAR_SPEED,
  GAP,
  JAM_COST,
  JUNCTION_R,
  REROUTE_AFTER,
  RING_AFTER,
} from './config';
import { type Candidate, entrySpeed, mayEnter } from './junctions';
import { DIRS, laneDir, laneOf, laneTo, type Network, opposite } from './network';
import { findRoute } from './routing';
import type { Color, Control, LaneId, Movement, NodeId } from './types';

export interface Car {
  id: number;
  color: Color;
  home: NodeId;
  dest: NodeId;
  phase: 'toDest' | 'toHome';
  route: LaneId[];
  /** Aktuelle Spur ist route[leg]. */
  leg: number;
  /** Front des Autos, 0 bis 1 auf der Spur. */
  pos: number;
  speed: number;
  waitedS: number;
  stoppedS: number;
  /** Kreuzung, auf die das Auto fahren darf oder auf der es gerade ist. */
  granted: NodeId | null;
  /** Regel, unter der es eingefahren ist. */
  grantedBy: Control | null;
}

export type NewCar = Pick<Car, 'id' | 'color' | 'home' | 'dest' | 'phase' | 'route'>;

const STOP_LINE = 1 - JUNCTION_R;
const PITCH = CAR_LEN + GAP;
/** Ab dieser Position auf der nächsten Spur ist das Heck von der Kreuzung. */
const CLEARED = JUNCTION_R + CAR_LEN;

const brakingDistance = (v: number) => (v * v) / (2 * BRAKE);

interface Request {
  car: Car;
  candidate: Candidate;
  /** Nah genug, dass jetzt entschieden werden muss. */
  due: boolean;
}

export class Traffic {
  readonly cars: Car[] = [];
  private lanes = new Map<LaneId, Car[]>();
  private nextRingCheck = 0;

  constructor(
    private readonly net: Network,
    private readonly controlAt: (n: NodeId) => Control,
  ) {}

  /** Autos einer Spur, vorderstes zuerst. */
  carsOnLane(l: LaneId): readonly Car[] {
    return this.lanes.get(l) ?? [];
  }

  /** Stellt ein Auto an den Anfang seiner Route. false, wenn dort kein Platz ist. */
  trySpawn(car: NewCar): boolean {
    const lane = car.route[0]!;
    const last = this.rearmost(lane);
    if (last && last.pos < PITCH) return false;
    const full: Car = {
      ...car,
      leg: 0,
      pos: 0,
      speed: 0,
      waitedS: 0,
      stoppedS: 0,
      granted: null,
      grantedBy: null,
    };
    this.cars.push(full);
    this.enterLane(full, lane);
    return true;
  }

  /** Bewegt alle Autos um dt und gibt die angekommenen zurück, die schon entfernt sind. */
  step(dt: number, time: number): Car[] {
    this.grantEntries(time);
    if (time >= this.nextRingCheck) {
      this.nextRingCheck = time + 1;
      this.releaseRings();
    }
    const speeds = this.cars.map((c) => this.nextSpeed(c, dt));
    const arrived: Car[] = [];
    this.cars.forEach((car, i) => {
      if (this.move(car, speeds[i]!, dt)) arrived.push(car);
    });
    if (arrived.length > 0) {
      const gone = new Set(arrived);
      this.cars.splice(0, this.cars.length, ...this.cars.filter((c) => !gone.has(c)));
    }
    return arrived;
  }

  /** Neue Wege für alle, etwa nach einer Änderung am Netz. */
  rerouteAll(): void {
    for (const car of this.cars) this.reroute(car);
  }

  /** Erste Spur, ab der ein Auto seinen Weg noch ändern kann. */
  replanLeg(car: Car): number {
    return car.granted !== null && laneTo(car.route[car.leg]!) === car.granted ? car.leg + 1 : car.leg;
  }

  private reroute(car: Car): void {
    const from = this.replanLeg(car);
    const goal = car.phase === 'toDest' ? car.dest : car.home;
    const route = findRoute(this.net, car.route[from]!, goal, this.jamCost);
    if (route) car.route = [...car.route.slice(0, from), ...route];
  }

  readonly jamCost = (l: LaneId): number => JAM_COST * this.carsOnLane(l).length;

  private rearmost(l: LaneId): Car | undefined {
    const cars = this.lanes.get(l);
    return cars?.[cars.length - 1];
  }

  private enterLane(car: Car, lane: LaneId): void {
    const cars = this.lanes.get(lane);
    if (cars) cars.push(car);
    else this.lanes.set(lane, [car]);
  }

  // --- Einfahrten ---

  private grantEntries(time: number): void {
    const requests = new Map<NodeId, Request[]>();
    const inside = new Map<NodeId, Car[]>();
    for (const car of this.cars) {
      if (car.granted !== null) {
        inside.set(car.granted, [...(inside.get(car.granted) ?? []), car]);
      }
      const request = this.requestOf(car);
      if (!request) continue;
      const n = laneTo(car.route[car.leg]!);
      const list = requests.get(n);
      if (list) list.push(request);
      else requests.set(n, [request]);
    }
    for (const [node, list] of requests) {
      const control = this.controlAt(node);
      const onNode = inside.get(node) ?? [];
      // Nach einem Regelwechsel muss die Kreuzung erst leer werden.
      if (onNode.some((c) => c.grantedBy!.kind !== control.kind)) continue;
      let open = list.filter((r) => this.exitIsFree(r.car, onNode));
      for (const r of [...open]) {
        if (!r.due || !this.exitIsFree(r.car, onNode)) continue;
        const others = open.filter((o) => o !== r).map((o) => o.candidate);
        const moves = onNode.map((c) => this.movementOver(c, node));
        if (!mayEnter(control, r.candidate, others, moves, time)) continue;
        r.car.granted = node;
        r.car.grantedBy = control;
        onNode.push(r.car);
        open = open.filter((o) => o !== r);
      }
    }
  }

  /** Das vorderste Auto einer Spur, das noch keine Einfahrt hat, meldet sich an. */
  private requestOf(car: Car): Request | null {
    const lane = car.route[car.leg]!;
    const node = laneTo(lane);
    if (car.pos < APPROACH_POS || car.granted === node || !this.net.isGated(node)) return null;
    if (this.carsOnLane(lane).find((c) => c.granted !== node) !== car) return null;
    return {
      car,
      candidate: {
        movement: this.movementOver(car, node),
        waitedS: car.waitedS,
        stoppedS: car.stoppedS,
      },
      // Erst die letzte Kreuzung ganz verlassen, dann die nächste belegen.
      due: car.granted === null && STOP_LINE - car.pos <= brakingDistance(car.speed) + 0.1,
    };
  }

  private movementOver(car: Car, node: NodeId): Movement {
    const i = laneTo(car.route[car.leg]!) === node ? car.leg : car.leg - 1;
    return { from: opposite(laneDir(car.route[i]!)), to: laneDir(car.route[i + 1]!) };
  }

  /** Hat hinter der Kreuzung noch ein Auto Platz, ohne sie zu blockieren? */
  private exitIsFree(car: Car, onNode: readonly Car[]): boolean {
    const exit = car.route[car.leg + 1]!;
    const heading = onNode.filter(
      (c) => c.route[c.leg] !== exit && c.route[c.leg + 1] === exit,
    ).length;
    return this.roomOn(exit) - heading * PITCH >= CLEARED;
  }

  /**
   * Stehen Kolonnen im Kreis, wartet jede auf Platz hinter der nächsten und nichts geht mehr.
   * Dann rücken alle Kolonnen des Rings gleichzeitig um ein Auto vor, notfalls auch bei Rot.
   */
  private releaseRings(): void {
    const checked = new Set<Car>();
    for (const start of this.cars) {
      const path: Car[] = [];
      let car: Car | null = start.waitedS >= RING_AFTER ? start : null;
      while (car && !checked.has(car)) {
        checked.add(car);
        path.push(car);
        car = this.blockerOf(car);
      }
      const from = car ? path.indexOf(car) : -1;
      if (from < 0) continue;
      const ring = path.slice(from);
      const nodes = ring.map((c) => laneTo(c.route[c.leg]!));
      const free = nodes.every(
        (n, i) => nodes.indexOf(n) === i && !this.cars.some((c) => c.granted === n),
      );
      if (!free) continue;
      ring.forEach((c, i) => {
        c.granted = nodes[i]!;
        c.grantedBy = this.controlAt(nodes[i]!);
      });
    }
  }

  /** Vorderstes Auto der Kolonne, die einem wartenden Auto die Ausfahrt versperrt. */
  private blockerOf(car: Car): Car | null {
    const node = laneTo(car.route[car.leg]!);
    if (car.granted !== null || !this.net.isGated(node) || this.exitIsFree(car, [])) return null;
    let lane: LaneId | null = car.route[car.leg + 1]!;
    while (lane !== null && !this.net.isGated(laneTo(lane))) lane = this.continuation(lane);
    const front = lane === null ? undefined : this.carsOnLane(lane)[0];
    return front && front.granted === null && front.waitedS >= RING_AFTER ? front : null;
  }

  /** Einzige Fortsetzung hinter einem Feld ohne Vortrittsregel, null am Ende der Strasse. */
  private continuation(lane: LaneId): LaneId | null {
    const node = laneTo(lane);
    if (this.net.isBuilding(node)) return null;
    const on = DIRS.map((d) => laneOf(node, d)).find(
      (l) => this.net.hasLane(l) && laneDir(l) !== opposite(laneDir(lane)),
    );
    return on ?? null;
  }

  /** So weit kann die Front eines weiteren Autos auf der Spur sicher vorrücken. */
  private roomOn(lane: LaneId): number {
    const node = laneTo(lane);
    if (this.net.isBuilding(node)) return Infinity;
    const last = this.rearmost(lane);
    if (last) {
      if (last.granted === node) return Infinity;
      return last.pos + brakingDistance(last.speed) - PITCH;
    }
    if (this.net.isGated(node)) return STOP_LINE;
    const on = this.continuation(lane);
    const next = on === null ? undefined : this.rearmost(on);
    return next ? 1 + next.pos + brakingDistance(next.speed) - PITCH : Infinity;
  }

  // --- Bewegung ---

  private nextSpeed(car: Car, dt: number): number {
    const lane = car.route[car.leg]!;
    const node = laneTo(lane);
    let max = CAR_SPEED;
    let gap = Infinity;

    if (this.net.isGated(node)) {
      const toLine = STOP_LINE - car.pos;
      if (car.granted !== node) gap = Math.max(0, toLine);
      const over = entrySpeed(car.granted === node ? car.grantedBy! : this.controlAt(node));
      max = Math.min(max, Math.sqrt(over * over + 2 * BRAKE * Math.max(0, toLine)));
    }
    if (car.granted !== null && car.granted !== node && car.pos < JUNCTION_R) {
      max = Math.min(max, entrySpeed(car.grantedBy!));
    }
    gap = Math.min(gap, this.gapToLeader(car));

    const safe = -BRAKE * dt + Math.sqrt((BRAKE * dt) ** 2 + 2 * BRAKE * Math.max(0, gap));
    return Math.max(0, Math.min(max, car.speed + ACCEL * dt, safe));
  }

  private gapToLeader(car: Car): number {
    const own = this.carsOnLane(car.route[car.leg]!);
    const i = own.indexOf(car);
    if (i > 0) return own[i - 1]!.pos - PITCH - car.pos;
    for (let ahead = 1; ahead <= 2; ahead++) {
      const lane = car.route[car.leg + ahead];
      if (lane === undefined) break;
      const leader = this.rearmost(lane);
      if (leader && leader !== car) return ahead - car.pos + leader.pos - PITCH;
    }
    return Infinity;
  }

  /** true, wenn das Auto am Ende seiner Route angekommen ist. */
  private move(car: Car, speed: number, dt: number): boolean {
    car.speed = speed;
    car.pos += speed * dt;
    this.trackWaiting(car, dt);
    if (car.pos >= 1) {
      this.lanes.get(car.route[car.leg]!)!.shift();
      car.pos -= 1;
      car.leg += 1;
      if (car.leg >= car.route.length) return true;
      this.enterLane(car, car.route[car.leg]!);
    }
    if (
      car.granted !== null &&
      car.granted !== laneTo(car.route[car.leg]!) &&
      car.pos >= CLEARED
    ) {
      car.granted = null;
      car.grantedBy = null;
    }
    return false;
  }

  private trackWaiting(car: Car, dt: number): void {
    const atLine = STOP_LINE - car.pos < 0.05 && car.granted === null;
    car.stoppedS = atLine && car.speed < 0.05 ? car.stoppedS + dt : 0;
    if (car.speed > 0.5) {
      car.waitedS = 0;
    } else if (car.speed < 0.1) {
      const before = Math.floor(car.waitedS / REROUTE_AFTER);
      car.waitedS += dt;
      if (Math.floor(car.waitedS / REROUTE_AFTER) > before) this.reroute(car);
    }
  }
}
