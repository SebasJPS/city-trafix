import { GRID_H, GRID_W } from './config';
import type { Dir, LaneId, NodeId } from './types';

export const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

/** Knoten eines Felds, -1 ausserhalb des Rasters. */
export const nodeAt = (x: number, y: number): NodeId =>
  x >= 0 && y >= 0 && x < GRID_W && y < GRID_H ? y * GRID_W + x : -1;
export const nodeX = (n: NodeId): number => n % GRID_W;
export const nodeY = (n: NodeId): number => Math.floor(n / GRID_W);
export const neighbor = (n: NodeId, d: Dir): NodeId => nodeAt(nodeX(n) + DX[d], nodeY(n) + DY[d]);

export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const laneOf = (from: NodeId, d: Dir): LaneId => from * 4 + d;
export const laneFrom = (l: LaneId): NodeId => l >> 2;
export const laneDir = (l: LaneId): Dir => (l & 3) as Dir;
export const laneTo = (l: LaneId): NodeId => neighbor(laneFrom(l), laneDir(l));
export const reverse = (l: LaneId): LaneId => laneOf(laneTo(l), opposite(laneDir(l)));

/** Richtung von a nach b, null wenn nicht benachbart. */
export function dirBetween(a: NodeId, b: NodeId): Dir | null {
  if (a < 0 || b < 0) return null;
  return DIRS.find((d) => neighbor(a, d) === b) ?? null;
}

export function laneBetween(a: NodeId, b: NodeId): LaneId {
  const d = dirBetween(a, b);
  if (d === null) throw new Error(`Felder ${a} und ${b} sind nicht benachbart`);
  return laneOf(a, d);
}

const dirsOf = (mask: number): Dir[] => DIRS.filter((d) => mask & (1 << d));

/** Strassen und Zufahrten auf dem Raster, je Feld als Bitmaske der Arme. */
export class Network {
  private streets = new Uint8Array(GRID_W * GRID_H);
  private driveways = new Uint8Array(GRID_W * GRID_H);
  private buildings = new Uint8Array(GRID_W * GRID_H);
  private closed = new Uint8Array(GRID_W * GRID_H * 4);

  addStreet(a: NodeId, b: NodeId): void {
    const l = laneBetween(a, b);
    this.streets[a]! |= 1 << laneDir(l);
    this.streets[b]! |= 1 << opposite(laneDir(l));
  }

  removeStreet(a: NodeId, b: NodeId): void {
    const l = laneBetween(a, b);
    this.streets[a]! &= ~(1 << laneDir(l));
    this.streets[b]! &= ~(1 << opposite(laneDir(l)));
    this.closed[l] = 0;
    this.closed[reverse(l)] = 0;
  }

  addDriveway(building: NodeId, street: NodeId): void {
    const l = laneBetween(building, street);
    this.buildings[building] = 1;
    this.driveways[building]! |= 1 << laneDir(l);
    this.driveways[street]! |= 1 << opposite(laneDir(l));
  }

  streetArms(n: NodeId): Dir[] {
    return dirsOf(this.streets[n]!);
  }

  drivewayArms(n: NodeId): Dir[] {
    return dirsOf(this.driveways[n]!);
  }

  isStreet(n: NodeId): boolean {
    return this.streets[n]! !== 0;
  }

  isBuilding(n: NodeId): boolean {
    return this.buildings[n] === 1;
  }

  /** Steuerbare Kreuzung: mindestens drei Strassenarme. */
  isJunction(n: NodeId): boolean {
    return this.streetArms(n).length >= 3;
  }

  /** Feld mit Vortrittsregel: mindestens drei Arme inklusive Zufahrten. */
  isGated(n: NodeId): boolean {
    return !this.isBuilding(n) && dirsOf(this.streets[n]! | this.driveways[n]!).length >= 3;
  }

  canAddStreet(a: NodeId, b: NodeId): boolean {
    const d = dirBetween(a, b);
    if (d === null || this.hasLane(laneOf(a, d))) return false;
    return [a, b].every(
      (n) => !this.isBuilding(n) && !(this.driveways[n]! && this.streetArms(n).length >= 2),
    );
  }

  hasLane(l: LaneId): boolean {
    const n = laneFrom(l);
    return ((this.streets[n]! | this.driveways[n]!) & (1 << laneDir(l))) !== 0;
  }

  private isStreetLane(l: LaneId): boolean {
    return (this.streets[laneFrom(l)]! & (1 << laneDir(l))) !== 0;
  }

  /** false gegen die Einbahnrichtung */
  isOpen(l: LaneId): boolean {
    return this.closed[l] === 0;
  }

  /** Ganzer Abschnitt zwischen zwei Kreuzungen, der l enthält, in Fahrtrichtung von l. */
  segment(l: LaneId): LaneId[] {
    if (!this.isStreetLane(l)) return [l];
    const seg = [l];
    for (let next = this.straightOn(l); next !== null && next !== l; next = this.straightOn(next)) {
      seg.push(next);
    }
    if (this.straightOn(seg[seg.length - 1]!) === l) return seg; // geschlossener Ring
    for (let back = this.straightOn(reverse(l)); back !== null; back = this.straightOn(back)) {
      seg.unshift(reverse(back));
    }
    return seg;
  }

  /** Einzige Fortsetzung auf der Strasse, null an Kreuzungen und Sackgassen. */
  private straightOn(l: LaneId): LaneId | null {
    const n = laneTo(l);
    const arms = this.streetArms(n);
    if (arms.length !== 2) return null;
    return laneOf(n, arms.find((d) => d !== opposite(laneDir(l)))!);
  }

  setOneWay(lanes: readonly LaneId[]): void {
    for (const l of lanes) {
      this.closed[l] = 0;
      this.closed[reverse(l)] = 1;
    }
  }

  clearOneWay(lanes: readonly LaneId[]): void {
    for (const l of lanes) {
      this.closed[l] = 0;
      this.closed[reverse(l)] = 0;
    }
  }

  clone(): Network {
    const c = new Network();
    c.streets.set(this.streets);
    c.driveways.set(this.driveways);
    c.buildings.set(this.buildings);
    c.closed.set(this.closed);
    return c;
  }
}
