/** Nach so vielen Sekunden Stillstand ist eine Spur ganz rot. */
const FULL_S = 14;
/** Darunter bleibt die Strasse grau, sonst flackerte es an jeder Kreuzung. */
const COLD = 0.14;

/** Wie sehr eine Spur stockt, von 0 bis 1. Es zählt das Auto, das am längsten steht. */
export function heatTarget(cars: readonly { waitedS: number }[]): number {
  let longest = 0;
  for (const c of cars) longest = Math.max(longest, c.waitedS);
  return Math.min(1, longest / FULL_S);
}

/** Farbe über dem Asphalt, von Orange bis Rot, null bei freier Fahrt */
export function heatPaint(heat: number): string | null {
  if (heat < COLD) return null;
  const t = (heat - COLD) / (1 - COLD);
  const green = Math.round(178 - 118 * t);
  const blue = Math.round(48 + 24 * t);
  return `rgba(255,${green},${blue},${Math.min(0.92, 0.2 + t * 6).toFixed(2)})`;
}

/** Merkt sich die Farbe jeder Spur, damit sie weich kommt und geht. */
export class HeatMap {
  private readonly heat = new Map<number, number>();

  /** Rückt einen Schritt näher an den Zielwert, schneller hinauf als hinunter. */
  next(lane: number, target: number): number {
    const now = this.heat.get(lane) ?? 0;
    const next = now + (target - now) * (target > now ? 0.08 : 0.04);
    if (next < 0.01) this.heat.delete(lane);
    else this.heat.set(lane, next);
    return next;
  }

  clear(): void {
    this.heat.clear();
  }
}
