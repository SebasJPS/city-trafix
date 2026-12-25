import { POLICE_HOLD, POLICE_REST_S, POLICE_S } from './config';
import { laneOf, type Network, reverse } from './network';
import type { Traffic } from './traffic';
import type { Dir, NodeId } from './types';

interface Patrol {
  /** null in der Pause */
  node: NodeId | null;
  arm: Dir;
  /** Frühestens dann winkt sie eine andere Kolonne. */
  holdUntil: number;
  /** Ende des Einsatzes oder der Pause */
  until: number;
}

/** Streifen, die gerade nicht bereit sind. Bereite zählt das Inventar. */
export class Police {
  private patrols: Patrol[] = [];

  constructor(
    private readonly net: Network,
    private readonly traffic: Traffic,
  ) {}

  /** Im Einsatz oder in der Pause */
  get busy(): number {
    return this.patrols.length;
  }

  isAt(n: NodeId): boolean {
    return this.patrols.some((p) => p.node === n);
  }

  /** Arm, den die Streife gerade winkt, null ohne Streife. */
  wavedArm(n: NodeId): Dir | null {
    return this.patrols.find((p) => p.node === n)?.arm ?? null;
  }

  /** Sekunden bis zum Ende des Einsatzes an dieser Kreuzung */
  leavesIn(n: NodeId, time: number): number | null {
    const patrol = this.patrols.find((p) => p.node === n);
    return patrol ? patrol.until - time : null;
  }

  /** Sekunden, bis wieder eine Streife bereit ist, 0 wenn alle bereit sind */
  readyIn(time: number): number {
    if (this.patrols.length === 0) return 0;
    return Math.min(...this.patrols.map((p) => p.until - time + (p.node === null ? 0 : POLICE_REST_S)));
  }

  send(n: NodeId, time: number): void {
    this.patrols.push({ node: n, arm: this.longestQueue(n), holdUntil: time + POLICE_HOLD, until: time + POLICE_S });
  }

  /** Gibt zurück, wie viele Streifen jetzt wieder bereit sind. */
  step(time: number): number {
    for (const p of this.patrols) {
      if (p.node === null) continue;
      if (time >= p.until || !this.net.isJunction(p.node)) {
        p.node = null;
        p.until = time + POLICE_REST_S;
      } else if (time >= p.holdUntil) {
        const arm = this.longestQueue(p.node);
        if (arm === p.arm) continue;
        p.arm = arm;
        p.holdUntil = time + POLICE_HOLD;
      }
    }
    const before = this.patrols.length;
    this.patrols = this.patrols.filter((p) => p.node !== null || time < p.until);
    return before - this.patrols.length;
  }

  private longestQueue(n: NodeId): Dir {
    const queue = (d: Dir) =>
      this.net.segment(reverse(laneOf(n, d))).reduce((sum, l) => sum + this.traffic.carsOnLane(l).length, 0);
    return this.net.streetArms(n).reduce((a, b) => (queue(b) > queue(a) ? b : a));
  }
}
