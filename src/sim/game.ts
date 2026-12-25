import { Accidents } from './accidents';
import {
  AREA_WEEKS,
  BUILDING_EVERY,
  CARS_PER_HOUSE,
  DISPATCH_EVERY,
  DT,
  GREEN_MAX,
  GREEN_MIN,
  GOAL_WEEKS,
  GRID_H,
  GRID_W,
  GROWTH_RETRY,
  HOUSES_PER_DEST,
  MIN_HOUSES_PER_DEST,
  OVERFLOW_S,
  PIN_EVERY,
  PIN_GROWTH,
  PIN_LIMIT,
  PIN_RAMP_S,
  RAMP_WEEKS,
  RECOVER_S,
  STAR_ORDERS,
  START_AREA,
  START_INVENTORY,
  STAY_S,
  STREET_EVERY,
  WEEK_S,
} from './config';
import { type Area, type Building, createStartCity, growBuilding, growStreet } from './growth';
import { defaultControl, shortenGreen } from './junctions';
import { DIRS, laneBetween, laneOf, type Network, reverse } from './network';
import { offerOrder, type Order, progressOf, type WeekStats } from './orders';
import { Police } from './police';
import { type Inventory, type Item, offerRewards, type Reward } from './rewards';
import { createRng, type Rng } from './rng';
import { distancesTo, driveOut, findRoute, reachableBuildings } from './routing';
import { type Car, Traffic } from './traffic';
import type { Color, Control, LaneId, Level, NodeId, SelectableControl } from './types';

export type Reason =
  | 'noStock'
  | 'notJunction'
  | 'badArms'
  | 'unreachable'
  | 'blocked'
  | 'occupied'
  | 'notYours'
  | 'alreadyWide'
  | 'tooTight'
  | 'noPatrol'
  | 'alreadyThere'
  | 'selfRegulated'
  | 'notNow';
export type Result = { ok: true } | { ok: false; reason: Reason };

export interface Destination {
  building: Building;
  /** Offene Fahrtwünsche */
  pins: number;
  /** 0 bis 1, bei 1 ist das Spiel vorbei */
  overflow: number;
  /** Autos, die schon unterwegs hierher sind */
  assigned: number;
  /** Spielzeit beim Einzug */
  since: number;
  nextPin: number;
}

interface House {
  building: Building;
  free: number;
}

interface OneWay {
  lanes: LaneId[];
  flipped: boolean;
}

export const COLORS: readonly Color[] = ['red', 'blue', 'yellow', 'green', 'purple'];

const OK: Result = { ok: true };
const fail = (reason: Reason): Result => ({ ok: false, reason });
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Was eine Regel aus dem Inventar braucht. */
function costOf(c: Control | undefined): Reward {
  switch (c?.kind) {
    case 'rightOfWay':
      return { stop: c.stops.length };
    case 'priority':
      return { priority: 1 };
    case 'signal':
      return { signal: 1 };
    case 'roundabout':
      return { roundabout: 1 };
    default:
      return {};
  }
}

/** Baufläche einer Woche, sie wächst bis zum ganzen Raster. */
export function areaOfWeek(week: number): Area {
  const t = (week - 1) / (AREA_WEEKS - 1);
  return {
    x0: Math.round(lerp(START_AREA.x0, 0, t)),
    y0: Math.round(lerp(START_AREA.y0, 0, t)),
    x1: Math.round(lerp(START_AREA.x1, GRID_W - 1, t)),
    y1: Math.round(lerp(START_AREA.y1, GRID_H - 1, t)),
  };
}

export class Game {
  readonly net: Network;
  readonly buildings: Building[];
  readonly traffic: Traffic;
  readonly police: Police;
  readonly accidents: Accidents;
  readonly destinations: Destination[] = [];
  readonly inventory: Inventory = { ...START_INVENTORY };
  week = 1;
  score = 0;
  status: 'running' | 'reward' | 'over' = 'running';
  offer: [Reward, Reward] | null = null;
  /** Sterne der geschafften Stadt, 0 solange das Ziel nicht erreicht ist */
  stars: 0 | 1 | 2 | 3 = 0;
  /** Bisher lief keine Warteleiste über. */
  neverFull = true;
  ordersDone = 0;
  /** Auftrag dieser Woche, null in der ersten */
  order: Order | null = null;
  /** Auftrag der nächsten Woche, solange die Belohnung wartet */
  nextOrder: Order | null = null;

  private ticks = 0;
  private weekStart = 0;
  /** Seit Wochenbeginn */
  private patrolsSent = 0;
  private accidentsBefore = 0;
  private nextCar = 1;
  private readonly houses: House[] = [];
  private readonly controls = new Map<NodeId, SelectableControl>();
  private oneWays: OneWay[] = [];
  private readonly ownRoads = new Set<LaneId>();
  /** Vom Spieler verbreiterte Abschnitte, je Ausbau eine Liste */
  private widened: LaneId[][] = [];
  private parked: { car: Car; until: number }[] = [];

  // Getrennte Zufallsquellen, damit Eingriffe das Wachstum möglichst wenig verändern.
  private readonly growthRng: Rng;
  private readonly demandRng: Rng;
  private readonly rewardRng: Rng;
  private readonly orderRng: Rng;
  private readonly wantedColors: Color[] = [];
  private nextBuilding: number = BUILDING_EVERY[0];
  private nextStreet: number = STREET_EVERY / 2;
  private nextDispatch = 0;

  constructor(
    seed: number,
    readonly level: Level = 'normal',
  ) {
    this.growthRng = createRng(seed);
    this.demandRng = createRng(seed ^ 0x5bd1e995);
    this.rewardRng = createRng(seed ^ 0x2545f491);
    this.orderRng = createRng(seed ^ 0x1b873593);
    const start = createStartCity(this.growthRng);
    this.net = start.net;
    this.buildings = [];
    this.traffic = new Traffic(this.net, (n) => this.controlAt(n));
    this.police = new Police(this.net, this.traffic);
    this.accidents = new Accidents(this.net, this.traffic, (n) => this.ruleAt(n));
    for (const b of start.buildings) this.moveIn(b);
  }

  /** Spielzeit in Sekunden */
  get time(): number {
    return this.ticks * DT;
  }

  get weekProgress(): number {
    return Math.min(1, (this.time - this.weekStart) / WEEK_S);
  }

  /** Sterne für eine geschaffte Stadt: einer sicher, je einer ohne überfüllte Leiste und für genug Aufträge. */
  get starsNow(): 1 | 2 | 3 {
    return (1 + Number(this.neverFull) + Number(this.ordersDone >= STAR_ORDERS)) as 1 | 2 | 3;
  }

  /** Stand für den Auftrag dieser Woche */
  get weekStats(): WeekStats {
    return {
      destinations: this.destinations.map((d) => ({ color: d.building.color, pins: d.pins })),
      longestWait: this.traffic.cars.reduce((s, c) => Math.max(s, c.waitedS), 0),
      patrols: this.patrolsSent,
      accidents: this.accidents.count - this.accidentsBefore,
    };
  }

  get area(): Area {
    return areaOfWeek(this.week);
  }

  /** Alle Streifen, auch die im Einsatz und in der Pause */
  get patrolCount(): number {
    return this.inventory.patrol + this.police.busy;
  }

  /** Feste Regel, die der Spieler gewählt hat oder die von selbst gilt. */
  ruleAt(n: NodeId): Control {
    return (this.net.isJunction(n) && this.controls.get(n)) || defaultControl(this.net, n);
  }

  /** Was gerade gilt. Eine Streife winkt, sobald ein Unfall geräumt ist, aber nie im Kreisel. */
  controlAt(n: NodeId): Control {
    const rule = this.ruleAt(n);
    const arm = this.police.wavedArm(n);
    if (arm === null || rule.kind === 'roundabout' || this.accidents.at(n)) return rule;
    return { kind: 'police', arm };
  }

  isOwnRoad(a: NodeId, b: NodeId): boolean {
    const l = laneBetween(a, b);
    return this.ownRoads.has(l) || this.ownRoads.has(reverse(l));
  }

  isOwnWide(l: LaneId): boolean {
    return this.widened.some((w) => w.includes(l) || w.includes(reverse(l)));
  }

  /** Ein fester Zeitschritt. Steht still, solange eine Belohnung wartet oder das Spiel vorbei ist. */
  step(): void {
    if (this.status !== 'running') return;
    this.ticks++;
    this.updateSignals();
    this.growCity();
    this.createDemand();
    this.dispatchCars();
    this.inventory.patrol += this.police.step(this.time);
    for (const car of this.traffic.step(DT, this.time)) this.arrive(car);
    if (this.level === 'rushhour') this.accidents.step(DT, this.time, (n) => this.police.isAt(n));
    this.sendHome();
    this.updateOverflow();
    this.checkOrder();
    if (this.status === 'running' && this.weekProgress >= 1) this.endWeek();
  }

  private checkOrder(): void {
    if (this.order?.state !== 'open') return;
    const { now, limit } = progressOf(this.order.goal, this.weekStats);
    if (now > limit) this.order.state = 'failed';
  }

  private endWeek(): void {
    if (this.order?.state === 'open') {
      this.order.state = 'done';
      this.ordersDone++;
      this.give(this.order.bonus);
    }
    if (this.week === GOAL_WEEKS) this.stars = this.starsNow;
    // Streifen und Unfälle zählen für den neuen Auftrag wieder von vorn.
    this.patrolsSent = 0;
    this.accidentsBefore = this.accidents.count;
    this.nextOrder = offerOrder(this.orderRng, this.week + 1, this.weekStats, this.level === 'rushhour', this.order?.goal.kind ?? null);
    this.offer = offerRewards(this.week, this.rewardRng, this.patrolCount);
    this.status = 'reward';
  }

  // --- Befehle ---

  chooseReward(i: 0 | 1): Result {
    if (this.status !== 'reward' || !this.offer) return fail('notNow');
    this.give(this.offer[i]);
    this.offer = null;
    this.status = 'running';
    this.week++;
    this.weekStart = this.time;
    this.order = this.nextOrder;
    this.nextOrder = null;
    const color = COLORS[this.week - 1];
    if (color) this.wantedColors.push(color);
    return OK;
  }

  setControl(n: NodeId, wanted: SelectableControl): Result {
    if (this.status === 'over') return fail('notNow');
    if (!this.net.isJunction(n)) return fail('notJunction');
    const arms = this.net.streetArms(n);
    const old = this.controls.get(n);
    let next = wanted;
    if (wanted.kind === 'priority' || wanted.kind === 'rightOfWay') {
      const picked = wanted.kind === 'priority' ? wanted.main : wanted.stops;
      if (new Set(picked).size !== picked.length || !picked.every((d) => arms.includes(d))) {
        return fail('badArms');
      }
    } else if (wanted.kind === 'signal') {
      const clamp = (s: number) => Math.min(GREEN_MAX, Math.max(GREEN_MIN, s));
      next = {
        kind: 'signal',
        green: [clamp(wanted.green[0]), clamp(wanted.green[1])],
        since: old?.kind === 'signal' ? old.since : this.time,
      };
    }
    if (!this.exchange(costOf(old), costOf(next))) return fail('noStock');
    this.controls.set(n, next);
    return OK;
  }

  /** Schickt eine freie Streife an eine Kreuzung. */
  sendPatrol(n: NodeId): Result {
    if (this.status === 'over') return fail('notNow');
    if (!this.net.isJunction(n)) return fail('notJunction');
    if (this.police.isAt(n)) return fail('alreadyThere');
    if (this.ruleAt(n).kind === 'roundabout' && !this.accidents.at(n)) return fail('selfRegulated');
    if (this.inventory.patrol < 1) return fail('noPatrol');
    this.inventory.patrol--;
    this.patrolsSent++;
    this.police.send(n, this.time);
    return OK;
  }

  /** Schaltet einen Abschnitt weiter: keine Einbahn, Richtung von l, Gegenrichtung, keine. */
  cycleOneWay(l: LaneId): Result {
    if (this.status === 'over') return fail('notNow');
    const existing = this.oneWays.find((o) => o.lanes.includes(l) || o.lanes.includes(reverse(l)));
    if (existing) {
      const back = existing.lanes.map(reverse).reverse();
      if (!existing.flipped && !this.tryNetwork((net) => net.setOneWay(back))) {
        existing.lanes = back;
        existing.flipped = true;
      } else {
        this.net.clearOneWay(existing.lanes);
        this.oneWays = this.oneWays.filter((o) => o !== existing);
        this.inventory.oneWay++;
        this.traffic.rerouteAll();
      }
      return OK;
    }
    if (this.inventory.oneWay < 1) return fail('noStock');
    const taken = new Set(this.oneWays.flatMap((o) => [...o.lanes, ...o.lanes.map(reverse)]));
    const lanes = this.net.segment(l).filter((x) => !taken.has(x));
    const back = lanes.map(reverse).reverse();
    // Geht nur eine Richtung, dann gilt der Wunsch dieser Richtung.
    const chosen = [lanes, back].find((way) => !this.tryNetwork((net) => net.setOneWay(way)));
    if (!chosen) return fail('unreachable');
    this.oneWays.push({ lanes: chosen, flipped: chosen === back });
    this.inventory.oneWay--;
    return OK;
  }

  addRoad(a: NodeId, b: NodeId): Result {
    if (this.status === 'over') return fail('notNow');
    const connected = [a, b].some((n) => n >= 0 && this.net.isStreet(n));
    if (!connected || !this.net.canAddStreet(a, b)) return fail('blocked');
    if (this.inventory.road < 1) return fail('noStock');
    if (!this.isQuiet(a) || !this.isQuiet(b)) return fail('occupied');
    const problem = this.tryNetwork((net) => net.addStreet(a, b));
    if (problem) return fail(problem);
    this.ownRoads.add(laneBetween(a, b));
    this.inventory.road--;
    return OK;
  }

  removeRoad(a: NodeId, b: NodeId): Result {
    if (this.status === 'over') return fail('notNow');
    if (!this.isOwnRoad(a, b)) return fail('notYours');
    if (!this.isQuiet(a) || !this.isQuiet(b)) return fail('occupied');
    const problem = this.tryNetwork((net) => net.removeStreet(a, b));
    if (problem) return fail(problem);
    const l = laneBetween(a, b);
    for (const gone of [l, reverse(l)]) this.ownRoads.delete(gone);
    this.inventory.road++;
    for (const o of this.oneWays) o.lanes = o.lanes.filter((x) => x !== l && x !== reverse(l));
    const emptied = this.oneWays.filter((o) => o.lanes.length === 0).length;
    this.inventory.oneWay += emptied;
    if (emptied > 0) this.oneWays = this.oneWays.filter((o) => o.lanes.length > 0);
    this.widened = this.widened.map((w) => w.filter((x) => x !== l && x !== reverse(l)));
    this.inventory.widen += this.widened.filter((w) => w.length === 0).length;
    this.widened = this.widened.filter((w) => w.length > 0);
    this.repairControl(a);
    this.repairControl(b);
    return OK;
  }

  /** Verbreitert den Abschnitt um l oder nimmt einen eigenen Ausbau zurück. */
  toggleWide(l: LaneId): Result {
    if (this.status === 'over') return fail('notNow');
    const own = this.widened.find((w) => w.includes(l) || w.includes(reverse(l)));
    if (own) {
      if (this.usesLeftTrack(own)) return fail('occupied');
      const problem = this.tryNetwork((net) => own.forEach((x) => net.setWide(x, false)));
      if (problem) return fail(problem);
      this.widened = this.widened.filter((w) => w !== own);
      this.inventory.widen++;
      return OK;
    }
    const lanes = this.net.segment(l).filter((x) => !this.net.isWide(x));
    if (lanes.length === 0) return fail('alreadyWide');
    if (this.inventory.widen < 1) return fail('noStock');
    const problem = this.tryNetwork((net) => lanes.forEach((x) => net.setWide(x, true)));
    if (problem) return fail(problem);
    this.widened.push(lanes);
    this.inventory.widen--;
    return OK;
  }

  /** Fährt auf der linken Spur dieser Strecken ein Auto, oder biegt gerade eines dorthin ein? */
  private usesLeftTrack(lanes: readonly LaneId[]): boolean {
    const both = new Set(lanes.flatMap((x) => [x, reverse(x)]));
    return this.traffic.cars.some(
      (c) =>
        (c.track === 1 && both.has(c.route[c.leg]!)) ||
        (c.prevTrack === 1 && c.leg > 0 && c.pos < 0.5 && both.has(c.route[c.leg - 1]!)) ||
        (c.nextTrack === 1 && c.granted !== null && both.has(c.route[c.leg + 1] ?? -1)),
    );
  }

  /** Nimmt eine Regel zurück, die nach dem Abbau eines Arms nicht mehr passt. */
  private repairControl(n: NodeId): void {
    const c = this.controls.get(n);
    if (!c) return;
    const arms = this.net.streetArms(n);
    if (arms.length >= 3) {
      if (c.kind === 'rightOfWay') {
        this.setControl(n, { kind: 'rightOfWay', stops: c.stops.filter((d) => arms.includes(d)) });
        return;
      }
      if (c.kind !== 'priority' || c.main.every((d) => arms.includes(d))) return;
    }
    this.give(costOf(c));
    this.controls.delete(n);
  }

  /** Ändert das Netz, wenn danach alle ihr Ziel noch erreichen und Platz haben, sonst der Grund. */
  private tryNetwork(change: (net: Network) => void): Reason | null {
    const trial = this.net.clone();
    change(trial);
    if (trial.isCramped()) return 'tooTight';
    if (!this.allConnected(trial)) return 'unreachable';
    change(this.net);
    this.traffic.rerouteAll();
    return null;
  }

  private allConnected(net: Network): boolean {
    const reach = new Map(this.buildings.map((b) => [b.node, reachableBuildings(net, b.node)]));
    const linked = this.buildings.every((from) =>
      this.buildings.every(
        (to) =>
          from.kind === to.kind || from.color !== to.color || reach.get(from.node)!.has(to.node),
      ),
    );
    return (
      linked &&
      this.traffic.cars.every((c) => {
        const goal = c.phase === 'toDest' ? c.dest : c.home;
        return findRoute(net, c.route[this.traffic.replanLeg(c)]!, goal) !== null;
      })
    );
  }

  private give(reward: Reward): void {
    for (const [item, n] of Object.entries(reward)) this.inventory[item as Item] += n;
  }

  /** Gibt das Alte zurück und nimmt das Neue. false ohne Änderung, wenn der Vorrat nicht reicht. */
  private exchange(old: Reward, next: Reward): boolean {
    const enough = Object.entries(next).every(
      ([item, n]) => this.inventory[item as Item] + (old[item as Item] ?? 0) >= n,
    );
    if (!enough) return false;
    this.give(old);
    for (const [item, n] of Object.entries(next)) this.inventory[item as Item] -= n;
    return true;
  }

  /** Kein Auto auf den Spuren, die an das Feld grenzen. */
  private isQuiet(n: NodeId): boolean {
    return DIRS.every((d) => {
      const l = laneOf(n, d);
      if (!this.net.hasLane(l)) return true;
      return this.traffic.carsOnLane(l).length === 0 && this.traffic.carsOnLane(reverse(l)).length === 0;
    });
  }

  private updateSignals(): void {
    for (const [n, c] of this.controls) {
      if (c.kind !== 'signal') continue;
      const next = shortenGreen(c, this.time, (d) => {
        const l = reverse(laneOf(n, d));
        return this.net.hasLane(l) && this.traffic.carsOnLane(l).length > 0;
      });
      if (next !== c) this.controls.set(n, next);
    }
  }

  // --- Wachstum ---

  private pinInterval(since: number): number {
    const [from, to] = PIN_EVERY;
    const byAge = lerp(from, to, (this.time - since) / PIN_RAMP_S);
    return byAge / (1 + PIN_GROWTH * (this.week - 1));
  }

  private moveIn(b: Building): void {
    this.buildings.push(b);
    if (b.kind === 'house') {
      this.houses.push({ building: b, free: CARS_PER_HOUSE });
    } else {
      const since = this.time;
      const nextPin = since + this.pinInterval(since) / 2;
      this.destinations.push({ building: b, pins: 0, overflow: 0, assigned: 0, since, nextPin });
    }
  }

  private growCity(): void {
    const canTouch = (n: NodeId) => this.isQuiet(n);
    if (this.time >= this.nextStreet) {
      const grown = growStreet(this.net, this.growthRng, this.area, canTouch);
      // Eine neue Kreuzung kann einen Einbahnabschnitt teilen, den ein Auto noch fertig fährt.
      if (grown) this.traffic.rerouteAll();
      this.nextStreet = this.time + (grown ? STREET_EVERY : GROWTH_RETRY);
    }
    if (this.time >= this.nextBuilding) {
      const { kind, color } = this.nextWanted();
      const b = growBuilding(
        this.net,
        this.buildings,
        this.growthRng,
        this.area,
        kind,
        color,
        canTouch,
      );
      if (b) {
        this.moveIn(b);
        if (this.wantedColors[0] === color) this.wantedColors.shift();
      }
      const [from, to] = BUILDING_EVERY;
      const usual = lerp(from, to, this.time / WEEK_S / (RAMP_WEEKS - 1));
      // Ohne genug Häuser staut sich ein Ziel ohne Schuld des Spielers.
      const urgent = this.neediest().ratio < MIN_HOUSES_PER_DEST;
      this.nextBuilding = this.time + (b && !urgent ? usual : GROWTH_RETRY);
    }
  }

  /** Neue Farben zuerst, dann Häuser, wo sie fehlen, sonst ein weiteres Ziel. */
  private nextWanted(): { kind: Building['kind']; color: Color } {
    const fresh = this.wantedColors[0];
    if (fresh) return { kind: 'dest', color: fresh };
    const { color, ratio } = this.neediest();
    return { kind: ratio >= HOUSES_PER_DEST ? 'dest' : 'house', color };
  }

  /** Farbe mit den wenigsten Häusern pro Ziel, bei Gleichstand die mit den wenigsten Zielen. */
  private neediest(): { color: Color; ratio: number } {
    const count = (list: readonly { building: Building }[], c: Color) =>
      list.filter((x) => x.building.color === c).length;
    return COLORS.map((color) => {
      const dests = count(this.destinations, color);
      return { color, dests, ratio: count(this.houses, color) / dests };
    })
      .filter((x) => x.dests > 0)
      .reduce((a, b) =>
        b.ratio < a.ratio || (b.ratio === a.ratio && b.dests < a.dests) ? b : a,
      );
  }

  // --- Fahrten ---

  private createDemand(): void {
    for (const d of this.destinations) {
      if (this.time < d.nextPin) continue;
      d.pins++;
      d.nextPin = this.time + this.pinInterval(d.since) * (0.8 + 0.4 * this.demandRng.next());
    }
  }

  private dispatchCars(): void {
    if (this.time < this.nextDispatch) return;
    this.nextDispatch = this.time + DISPATCH_EVERY;
    for (const d of this.destinations) {
      if (d.pins <= d.assigned) continue;
      const ready = this.houses.filter(
        (h) => h.free > 0 && h.building.color === d.building.color && this.canLeave(h.building.node),
      );
      if (ready.length === 0) continue;
      const cost = distancesTo(this.net, d.building.node, this.traffic.jamCost);
      ready.sort((a, b) => cost.get(a.building.node)! - cost.get(b.building.node)!);
      for (const house of ready) {
        if (d.pins <= d.assigned) break;
        const route = this.routeBetween(house.building, d.building);
        const id = this.nextCar;
        const { color, node: home } = house.building;
        const dest = d.building.node;
        if (!this.traffic.trySpawn({ id, color, home, dest, phase: 'toDest', route })) continue;
        this.nextCar++;
        house.free--;
        d.assigned++;
      }
    }
  }

  private canLeave(building: NodeId): boolean {
    return this.traffic.carsOnLane(driveOut(this.net, building)).length === 0;
  }

  private routeBetween(from: Building, to: Building): LaneId[] {
    const route = findRoute(this.net, driveOut(this.net, from.node), to.node, this.traffic.jamCost);
    if (!route) throw new Error(`Kein Weg von ${from.node} nach ${to.node}`);
    return route;
  }

  private arrive(car: Car): void {
    if (car.phase === 'toHome') {
      this.houses.find((h) => h.building.node === car.home)!.free++;
      return;
    }
    const d = this.destinations.find((x) => x.building.node === car.dest)!;
    d.pins--;
    d.assigned--;
    this.score++;
    this.parked.push({ car, until: this.time + STAY_S });
  }

  private sendHome(): void {
    this.parked = this.parked.filter(({ car, until }) => {
      if (this.time < until || !this.canLeave(car.dest)) return true;
      const route = findRoute(this.net, driveOut(this.net, car.dest), car.home, this.traffic.jamCost)!;
      const { id, color, home, dest } = car;
      return !this.traffic.trySpawn({ id, color, home, dest, phase: 'toHome', route });
    });
  }

  private updateOverflow(): void {
    for (const d of this.destinations) {
      const rate = d.pins > PIN_LIMIT ? DT / OVERFLOW_S : -DT / RECOVER_S;
      if (d.pins > PIN_LIMIT) this.neverFull = false;
      d.overflow = Math.min(1, Math.max(0, d.overflow + rate));
      if (d.overflow >= 1 - 1e-9) this.status = 'over';
    }
  }
}
