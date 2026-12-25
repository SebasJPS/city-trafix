import {
  ACCEL,
  APPROACH,
  BRAKE,
  CAR_LEN,
  CAR_SPEED,
  GAP,
  JAM_COST,
  REROUTE_AFTER,
  RING_AFTER,
  WIDE_JUNCTION_PACE,
  WIDE_SPEED,
} from './config';
import { type Candidate, conflicts, entrySpeed, mayEnter } from './junctions';
import { DIRS, laneDir, laneFrom, laneOf, laneTo, type Network, opposite } from './network';
import { findRoute } from './routing';
import type { Color, Control, LaneId, Movement, NodeId, Track } from './types';

export interface Car {
  id: number;
  color: Color;
  home: NodeId;
  dest: NodeId;
  phase: 'toDest' | 'toHome';
  route: LaneId[];
  /** Aktuelle Spur ist route[leg]. */
  leg: number;
  /** Fahrspur auf der aktuellen, der letzten und der nächsten Strecke. */
  track: Track;
  prevTrack: Track;
  nextTrack: Track;
  /** Front des Autos, 0 bis 1 auf der Spur. */
  pos: number;
  speed: number;
  waitedS: number;
  stoppedS: number;
  /** Kreuzung, auf die das Auto fahren darf oder auf der es gerade ist. */
  granted: NodeId | null;
  /** Regel, unter der es eingefahren ist. */
  grantedBy: Control | null;
  /** Steht nach einem Unfall, bis geräumt ist. */
  crashed: boolean;
}

export type NewCar = Pick<Car, 'id' | 'color' | 'home' | 'dest' | 'phase' | 'route'>;

const PITCH = CAR_LEN + GAP;
/** Erst ab diesem Unterschied lohnt sich die andere Spur. */
const TRACK_SWITCH = 2;
/** So weit muss ein Auto für einen Unfall auf der Kreuzung sein, und so nah das andere davor. */
const CRASH_FROM = 0.9;
const CRASH_REACH = 0.12;

function turnBetween(into: LaneId, out: LaneId): 'straight' | 'left' | 'right' {
  const turn = (laneDir(out) - laneDir(into) + 4) % 4;
  return turn === 0 ? 'straight' : turn === 3 ? 'left' : 'right';
}

const brakingDistance = (v: number) => (v * v) / (2 * BRAKE);

interface Request {
  car: Car;
  candidate: Candidate;
  /** Nah genug, dass jetzt entschieden werden muss. */
  due: boolean;
}

export class Traffic {
  readonly cars: Car[] = [];
  /** Kreuzungen, auf die in diesem Schritt ein Auto gefahren ist, dessen Weg ein anderes kreuzt. */
  readonly meetings: NodeId[] = [];
  /** Autos je Fahrspur, Schlüssel ist Strecke * 2 + Fahrspur, vorderstes zuerst. */
  private lanes = new Map<number, Car[]>();
  private nextRingCheck = 0;

  constructor(
    private readonly net: Network,
    private readonly controlAt: (n: NodeId) => Control,
  ) {}

  /** Alle Autos einer Strecke, auf breiten Strassen zuerst die der rechten Fahrspur. */
  carsOnLane(l: LaneId): readonly Car[] {
    const left = this.onTrack(l, 1);
    return left.length > 0 ? [...this.onTrack(l, 0), ...left] : this.onTrack(l, 0);
  }

  /** Autos einer Fahrspur, vorderstes zuerst. */
  private onTrack(l: LaneId, track: Track): readonly Car[] {
    return this.lanes.get(l * 2 + track) ?? [];
  }

  /** Haltelinie am Ende einer Strecke */
  private stopLine(l: LaneId): number {
    return 1 - this.net.reach(laneTo(l), opposite(laneDir(l)));
  }

  /** Ab dieser Position auf der Strecke hinter einer Kreuzung ist das Heck von ihr herunter. */
  private cleared(l: LaneId): number {
    return this.net.reach(laneFrom(l), laneDir(l)) + CAR_LEN;
  }

  /** Stellt ein Auto an den Anfang seiner Route. false, wenn dort kein Platz ist. */
  trySpawn(car: NewCar): boolean {
    const lane = car.route[0]!;
    const last = this.rearmost(lane, 0);
    if (last && last.pos < PITCH) return false;
    const full: Car = {
      ...car,
      leg: 0,
      track: 0,
      prevTrack: 0,
      nextTrack: 0,
      pos: 0,
      speed: 0,
      waitedS: 0,
      stoppedS: 0,
      granted: null,
      grantedBy: null,
      crashed: false,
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

  /**
   * Lässt ein Auto mitten auf der Kreuzung und eines, das davor wartet, zusammenstossen.
   * null, wenn gerade keine zwei Autos auf sich kreuzenden Wegen dort sind.
   */
  crashAt(n: NodeId): [Car, Car] | null {
    const near = this.cars.filter((c) => laneTo(c.route[c.leg]!) === n && c.leg + 1 < c.route.length);
    const crossing = near.filter((c) => c.granted === n && c.pos >= CRASH_FROM);
    const waiting = near.filter(
      (c) => c.granted === null && this.stopLine(c.route[c.leg]!) - c.pos < CRASH_REACH && this.onTrack(c.route[c.leg]!, c.track).find((o) => o.granted !== n) === c,
    );
    for (const a of crossing) {
      const over = this.movementOver(a, n);
      const b = waiting.find((c) => {
        const wants = this.movementOver(c, n);
        return wants.from !== over.from && conflicts(a.grantedBy!, over, wants);
      });
      if (!b) continue;
      for (const car of [a, b]) {
        car.crashed = true;
        car.speed = 0;
        car.waitedS = 0; // Ein Unfall ist kein Stau, den die Notfallregeln auflösen dürfen.
      }
      return [a, b];
    }
    return null;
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

  readonly jamCost = (l: LaneId): number => 
    (JAM_COST * this.carsOnLane(l).length) / (this.net.isWide(l) ? 2 : 1);

  private rearmost(l: LaneId, track: Track): Car | undefined {
    const cars = this.onTrack(l, track);
    return cars[cars.length - 1];
  }

  private enterLane(car: Car, lane: LaneId): void {
    const key = lane * 2 + car.track;
    const cars = this.lanes.get(key);
    if (cars) cars.push(car);
    else this.lanes.set(key, [car]);
  }

  /**
   * Fahrspur hinter dem nächsten Feld. Wer als Nächstes abbiegt, ordnet sich dafür ein,
   * solange die Kolonne dort nicht viel länger ist. Über Kreuzungen bleibt man in seiner
   * Spur, gewechselt wird eher bei Zufahrten. Breite Strassen verengen sich nur an Feldern
   * mit Vortrittsregel, also wechselt sonst niemand.
   */
  private chooseTrack(car: Car): Track {
    const exit = car.route[car.leg + 1];
    if (exit === undefined || !this.net.isWide(exit)) return 0;
    const node = laneFrom(exit);
    if (!this.net.isGated(node)) return car.track;
    const turn = turnBetween(car.route[car.leg]!, exit);
    const ahead = this.nextTurn(car);
    if (ahead?.last) return ahead.track;
    const keeps = turn === 'straight' && this.net.isJunction(node);
    const wanted = keeps ? car.track : (ahead?.track ?? (turn === 'left' ? 1 : 0));
    const other: Track = wanted === 0 ? 1 : 0;
    const longer = this.onTrack(exit, wanted).length - this.onTrack(exit, other).length;
    return longer >= TRACK_SWITCH ? other : wanted;
  }

  /** Spur fürs nächste Abbiegen. `last`: vorher kommt kein Feld mehr, an dem man wechseln kann. */
  private nextTurn(car: Car): { track: Track; last: boolean } | null {
    let last = true;
    for (let i = car.leg + 1; i + 1 < car.route.length; i++) {
      if (!this.net.isGated(laneTo(car.route[i]!))) continue;
      const turn = turnBetween(car.route[i]!, car.route[i + 1]!);
      if (turn !== 'straight') return { track: turn === 'left' ? 1 : 0, last };
      last = false;
    }
    return null;
  }

  // --- Einfahrten ---

  private grantEntries(time: number): void {
    this.meetings.length = 0;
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
        const { movement } = r.candidate;
        if (others.some((o) => conflicts(control, movement, o.movement))) this.meetings.push(node);
        open = open.filter((o) => o !== r);
      }
    }
  }

  /** Das vorderste Auto einer Spur, das noch keine Einfahrt hat, meldet sich an. */
  private requestOf(car: Car): Request | null {
    const lane = car.route[car.leg]!;
    const node = laneTo(lane);
    const toLine = this.stopLine(lane) - car.pos;
    if (car.crashed || toLine > APPROACH || car.granted === node || !this.net.isGated(node)) return null;
    if (this.onTrack(lane, car.track).find((c) => c.granted !== node) !== car) return null;
    car.nextTrack = this.chooseTrack(car);
    return {
      car,
      candidate: {
        movement: this.movementOver(car, node),
        waitedS: car.waitedS,
        stoppedS: car.stoppedS,
      },
      // Erst die letzte Kreuzung ganz verlassen, dann die nächste belegen.
      due: car.granted === null && toLine <= brakingDistance(car.speed) + 0.1,
    };
  }

  private movementOver(car: Car, node: NodeId): Movement {
    const i = laneTo(car.route[car.leg]!) === node ? car.leg : car.leg - 1;
    const before = i === car.leg;
    const [into, out] = [car.route[i]!, car.route[i + 1]!];
    const [wideIn, wideOut] = [this.net.isWide(into), this.net.isWide(out)];
    return {
      from: opposite(laneDir(into)),
      to: laneDir(out),
      fromTrack: before ? car.track : car.prevTrack,
      toTrack: before ? car.nextTrack : car.track,
      tight: wideIn && wideOut && turnBetween(into, out) === 'right',
      wide: wideIn || wideOut,
    };
  }

  /** Hat hinter der Kreuzung noch ein Auto Platz, ohne sie zu blockieren? */
  private exitIsFree(car: Car, onNode: readonly Car[]): boolean {
    const exit = car.route[car.leg + 1]!;
    const heading = onNode.filter(
      (c) =>
        c.route[c.leg] !== exit && c.route[c.leg + 1] === exit && c.nextTrack === car.nextTrack,
    ).length;
    return this.roomOn(exit, car.nextTrack) - heading * PITCH >= this.cleared(exit);
  }

  /**
   * Stehen Kolonnen im Kreis, wartet jede auf Platz hinter der nächsten und nichts geht mehr.
   * Dann rücken alle Kolonnen des Rings gleichzeitig um ein Auto vor, notfalls auch bei Rot.
   */
  private releaseRings(): void {
    this.releaseTails();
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
      const moves = ring.map((c, i) => this.movementOver(c, nodes[i]!));
      // Führt der Ring zweimal über dieselbe Kreuzung, dürfen sich die Fahrten nicht kreuzen.
      const free = nodes.every((n, i) => {
        const j = nodes.indexOf(n);
        const crosses = j !== i && conflicts(this.controlAt(n), moves[j]!, moves[i]!);
        return !crosses && !this.cars.some((c) => c.granted === n);
      });
      if (!free) continue;
      ring.forEach((c, i) => {
        c.granted = nodes[i]!;
        c.grantedBy = this.controlAt(nodes[i]!);
      });
    }
  }

  /**
   * Rückt eine Haltelinie nach einem Umbau zurück, kann ein Heck auf der Kreuzung dahinter
   * stehen bleiben. Es gibt sie nach einer Weile frei, sonst sperrt es sie für immer.
   */
  private releaseTails(): void {
    for (const car of this.cars) {
      const passed = car.granted !== null && car.granted !== laneTo(car.route[car.leg]!);
      if (!passed || car.waitedS < RING_AFTER) continue;
      car.granted = null;
      car.grantedBy = null;
    }
  }

  /** Vorderstes Auto der Kolonne, die einem wartenden Auto die Ausfahrt versperrt. */
  private blockerOf(car: Car): Car | null {
    const node = laneTo(car.route[car.leg]!);
    if (car.granted !== null || !this.net.isGated(node) || this.exitIsFree(car, [])) return null;
    let lane: LaneId | null = car.route[car.leg + 1]!;
    while (lane !== null && !this.net.isGated(laneTo(lane))) lane = this.continuation(lane);
    const front = lane === null ? undefined : this.onTrack(lane, car.nextTrack)[0];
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
  private roomOn(lane: LaneId, track: Track): number {
    const node = laneTo(lane);
    if (this.net.isBuilding(node)) return Infinity;
    const last = this.rearmost(lane, track);
    if (last) {
      if (last.granted === node) return Infinity;
      return last.pos + brakingDistance(last.speed) - PITCH;
    }
    if (this.net.isGated(node)) return this.stopLine(lane);
    const on = this.continuation(lane);
    const next = on === null ? undefined : this.rearmost(on, track);
    return next ? 1 + next.pos + brakingDistance(next.speed) - PITCH : Infinity;
  }

  // --- Bewegung ---

  private nextSpeed(car: Car, dt: number): number {
    if (car.crashed) return 0;
    const lane = car.route[car.leg]!;
    const node = laneTo(lane);
    const limit = this.net.isWide(lane) ? WIDE_SPEED : CAR_SPEED;
    // Wer von einer Hauptstrasse kommt, ist noch zu schnell und bremst ab.
    let max = Math.max(limit, car.speed - BRAKE * dt);
    let gap = Infinity;

    if (this.net.isGated(node)) {
      const toLine = this.stopLine(lane) - car.pos;
      if (car.granted !== node) gap = Math.max(0, toLine);
      const over = this.speedOver(node, car.granted === node ? car.grantedBy! : this.controlAt(node));
      max = Math.min(max, Math.sqrt(over * over + 2 * BRAKE * Math.max(0, toLine)));
    }
    if (car.granted !== null && car.granted !== node && car.pos < this.net.reach(laneFrom(lane), laneDir(lane))) {
      max = Math.min(max, this.speedOver(car.granted, car.grantedBy!));
    }
    gap = Math.min(gap, this.gapToLeader(car));

    const safe = -BRAKE * dt + Math.sqrt((BRAKE * dt) ** 2 + 2 * BRAKE * Math.max(0, gap));
    return Math.max(0, Math.min(max, car.speed + ACCEL * dt, safe));
  }

  private speedOver(node: NodeId, control: Control): number {
    if (!this.net.hasWideArm(node)) return entrySpeed(control);
    return Math.min(WIDE_SPEED, entrySpeed(control) * WIDE_JUNCTION_PACE);
  }

  private gapToLeader(car: Car): number {
    const own = this.onTrack(car.route[car.leg]!, car.track);
    const i = own.indexOf(car);
    if (i > 0) return own[i - 1]!.pos - PITCH - car.pos;
    const crosses = car.granted === laneTo(car.route[car.leg]!);
    const track = crosses ? car.nextTrack : car.track;
    for (let ahead = 1; ahead <= 2; ahead++) {
      const lane = car.route[car.leg + ahead];
      if (lane === undefined) break;
      const node = laneFrom(lane);
      // Vor einem Feld mit Vortrittsregel hält schon die Haltelinie das Auto auf.
      if (this.net.isGated(node) && car.granted !== node) break;
      const leader = this.rearmost(lane, track);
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
      const crossed = car.granted === laneTo(car.route[car.leg]!);
      this.lanes.get(car.route[car.leg]! * 2 + car.track)!.shift();
      car.pos -= 1;
      car.leg += 1;
      car.prevTrack = car.track;
      if (crossed) car.track = car.nextTrack;
      if (car.leg >= car.route.length) return true;
      this.enterLane(car, car.route[car.leg]!);
    }
    if (
      car.granted !== null &&
      car.granted !== laneTo(car.route[car.leg]!) &&
      car.pos >= this.cleared(car.route[car.leg]!)
    ) {
      car.granted = null;
      car.grantedBy = null;
    }
    return false;
  }

  private trackWaiting(car: Car, dt: number): void {
    if (car.crashed) return;
    const atLine = this.stopLine(car.route[car.leg]!) - car.pos < 0.05 && car.granted === null;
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
