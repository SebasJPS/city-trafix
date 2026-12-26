import type { Point } from './pose';

/** Einfache Formen in Weltkoordinaten, ein Feld ist 1 breit. */
export class Pen {
  /** So viele Felder rückt ein Punkt in der Höhe 1 nach hinten, siehe Tilt. */
  rise = 1;

  constructor(readonly ctx: CanvasRenderingContext2D) {}

  stroke(path: Path2D, color: string, width: number): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke(path);
  }

  fill(path: Path2D, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fill(path);
  }

  line(a: Point, b: Point, color: string, width: number): void {
    const p = new Path2D();
    p.moveTo(a.x, a.y);
    p.lineTo(b.x, b.y);
    this.stroke(p, color, width);
  }

  dot(p: Point, r: number, color: string): void {
    this.ellipse(p, r, r, color);
  }

  ellipse(p: Point, rx: number, ry: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.ellipse(p.x, p.y, rx, ry, 0, 0, 2 * Math.PI);
    this.ctx.fill();
  }

  box(x: number, y: number, w: number, h: number, r: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, r);
    this.ctx.fill();
  }

  shape(points: readonly (readonly [number, number])[], color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    for (const [x, y] of points) this.ctx.lineTo(x, y);
    this.ctx.fill();
  }

  /** Zeichnet aufrecht statt flach auf dem Boden. Darin ist der Bodenpunkt `p` der Nullpunkt. */
  upright(p: Point, draw: () => void): void {
    const { ctx } = this;
    const m = ctx.getTransform();
    const scale = Math.hypot(m.a, m.b);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f);
    draw();
    ctx.restore();
  }

  polygon(p: Point, sides: number, r: number, color: string, turn: number): void {
    const corners = Array.from({ length: sides }, (_, i) => {
      const a = turn + (i * 2 * Math.PI) / sides;
      return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r] as const;
    });
    this.shape(corners, color);
  }
}
