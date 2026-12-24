import { DT } from './sim/config';

/** Längste Echtzeit pro Bild. Mehr, etwa nach einem Tabwechsel, verfällt. */
const MAX_FRAME_S = 0.25;

/** Übersetzt Bildschirmbilder in feste Zeitschritte. */
export class Loop {
  speed: 0 | 1 | 3 = 1;
  private last: number | null = null;
  private pending = 0;

  constructor(
    private readonly step: () => void,
    /** `lag` sind die Sekunden, die das Bild hinter dem letzten Schritt liegt. */
    private readonly draw: (lag: number) => void,
  ) {}

  frame(nowMs: number): void {
    const elapsed = this.last === null ? 0 : Math.max(0, (nowMs - this.last) / 1000);
    this.last = nowMs;
    this.pending += Math.min(MAX_FRAME_S, elapsed) * this.speed;
    while (this.pending >= DT) {
      this.pending -= DT;
      this.step();
    }
    this.draw(DT - this.pending);
  }
}
