import {
  ACCIDENT_NOTICE,
  ACCIDENT_S,
  POLICE_CLEARS,
  RISK_DECAY,
  RISK_PER_MEETING,
  RISK_SHARE,
  RISK_WARN,
  RISK_WARN_ENDS,
} from './config';
import type { Network } from './network';
import type { Car, Traffic } from './traffic';
import type { Control, NodeId } from './types';

export interface Accident {
  cars: [Car, Car];
  /** Sekunden bis geräumt ist, mit Polizei vergehen sie schneller. */
  left: number;
}

interface Risk {
  /** 0 bis 1 */
  value: number;
  /** Seit wann das Warnzeichen steht, null ohne Warnung */
  warnedAt: number | null;
}

/**
 * Unfälle ohne Zufall: Begegnungen auf einer Kreuzung erhöhen ihr Risiko, je nach Regel
 * verschieden stark, mit der Zeit sinkt es wieder. Vor jedem Unfall steht ein Warnzeichen.
 */
export class Accidents {
  readonly active = new Map<NodeId, Accident>();
  /** Alle bisherigen Unfälle */
  count = 0;
  private readonly risks = new Map<NodeId, Risk>();

  constructor(
    private readonly net: Network,
    private readonly traffic: Traffic,
    private readonly ruleAt: (n: NodeId) => Control,
  ) {}

  at(n: NodeId): Accident | null {
    return this.active.get(n) ?? null;
  }

  isDangerous(n: NodeId): boolean {
    return (this.risks.get(n)?.warnedAt ?? null) !== null;
  }

  get hasWarning(): boolean {
    return [...this.risks.values()].some((r) => r.warnedAt !== null);
  }

  step(dt: number, time: number, isPoliced: (n: NodeId) => boolean): void {
    for (const [n, accident] of this.active) {
      accident.left -= dt * (isPoliced(n) ? POLICE_CLEARS : 1);
      if (accident.left > 0) continue;
      for (const car of accident.cars) car.crashed = false;
      this.active.delete(n);
    }
    for (const n of this.traffic.meetings) {
      if (!this.net.isJunction(n) || this.active.has(n) || isPoliced(n)) continue;
      const risk = this.risks.get(n) ?? { value: 0, warnedAt: null };
      risk.value = Math.min(1, risk.value + RISK_PER_MEETING * shareOf(this.ruleAt(n)));
      this.risks.set(n, risk);
    }
    for (const [n, risk] of this.risks) {
      risk.value -= RISK_DECAY * dt;
      if (risk.value >= RISK_WARN) risk.warnedAt ??= time;
      else if (risk.value < RISK_WARN_ENDS) risk.warnedAt = null;
      if (risk.value <= 0 || !this.net.isJunction(n)) this.risks.delete(n);
      else if (this.isDue(risk, time) && !isPoliced(n)) this.crash(n);
    }
  }

  private isDue(risk: Risk, time: number): boolean {
    // Knapp unter 1, weil das Risiko zwischen zwei Begegnungen schon wieder sinkt.
    return risk.value > 1 - RISK_PER_MEETING && risk.warnedAt !== null && time - risk.warnedAt >= ACCIDENT_NOTICE;
  }

  /** Wartet, bis gerade zwei Autos passend stehen. */
  private crash(n: NodeId): void {
    const cars = this.traffic.crashAt(n);
    if (!cars) return;
    this.active.set(n, { cars, left: ACCIDENT_S });
    this.risks.delete(n);
    this.count++;
  }
}

/** Anteil am Risiko einer Kreuzung ohne Regel */
function shareOf(c: Control): number {
  switch (c.kind) {
    case 'rightOfWay':
      return c.stops.length > 0 ? RISK_SHARE.stop : RISK_SHARE.plain;
    case 'priority':
    case 'signal':
    case 'roundabout':
      return RISK_SHARE[c.kind];
    default:
      return 0;
  }
}
