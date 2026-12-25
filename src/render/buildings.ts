import { PIN_LIMIT } from '../sim/config';
import type { Color } from '../sim/types';
import type { Pen } from './pen';
import type { Point } from './pose';
import { INK, LINE, PAINT, SIGNAL, SYMBOL } from './theme';
import type { Waiting } from './waiting';

/** Kleines Haus: ein Umriss in der Farbe seines Ziels. Es bleibt im Feld, sonst verdeckte es Autos dahinter. */
export function drawHouse(pen: Pen, color: Color, { x, y }: Point): void {
  pen.shape([[x, y - 0.38], [x + 0.3, y - 0.1], [x + 0.3, y + 0.32], [x - 0.3, y + 0.32], [x - 0.3, y - 0.1]], PAINT[color]);
  drawPictogram(pen, color, { x, y: y + 0.08 }, 0.17, SYMBOL[color], PAINT[color]);
}

/** Ziel als grosses Schild. Darunter ist Platz für die Warteleiste. */
export function drawShop(pen: Pen, color: Color, { x, y }: Point): void {
  pen.box(x - 0.46, y - 0.48, 0.92, 0.74, 0.1, PAINT[color]);
  drawPictogram(pen, color, { x, y: y - 0.11 }, 0.26, SYMBOL[color], PAINT[color]);
}

const LEVEL_PAINT = { calm: INK, busy: '#ef9400', over: SIGNAL.red } as const;

/** Füllt sich mit jeder wartenden Fahrt, unter dem Ziel mit der Mitte `c`. */
export function drawWaitBar(pen: Pen, c: Point, w: Waiting): void {
  const [x, y, width, height] = [c.x - 0.46, c.y + 0.31, 0.92, 0.15];
  pen.box(x, y, width, height, 0.05, LINE);
  if (w.filled > 0) pen.box(x, y, (width * w.filled) / PIN_LIMIT, height, 0.05, LEVEL_PAINT[w.level]);
}

/** Café, Bad, Schule, Park oder Kino. So ist jede Farbe auch ohne Farbsehen erkennbar. */
export function drawPictogram(pen: Pen, color: Color, at: Point, r: number, paint: string, ground: string): void {
  const { ctx } = pen;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(r, r);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (color) {
    case 'red': {
      ctx.fillStyle = paint;
      ctx.beginPath();
      ctx.roundRect(-0.75, -0.35, 1.15, 1, [0.1, 0.1, 0.45, 0.45]);
      ctx.fill();
      pen.stroke(new Path2D('M0.45 -0.28A0.3 0.3 0 0 1 0.45 0.3'), paint, 0.2);
      pen.stroke(new Path2D('M-0.45 -0.55Q-0.3 -0.72 -0.45 -0.92M-0.1 -0.55Q0.05 -0.72 -0.1 -0.92'), paint, 0.16);
      break;
    }
    case 'blue':
      for (const y of [-0.5, 0, 0.5]) {
        pen.stroke(new Path2D(`M-0.85 ${y}Q-0.42 ${y - 0.42} 0 ${y}T0.85 ${y}`), paint, 0.24);
      }
      break;
    case 'yellow':
      ctx.fillStyle = paint;
      for (const s of [-1, 1]) {
        ctx.fill(new Path2D(`M${0.07 * s} -0.45Q${0.45 * s} -0.8 ${0.92 * s} -0.55V0.55Q${0.45 * s} 0.3 ${0.07 * s} 0.65Z`));
      }
      break;
    case 'green':
      pen.box(-0.13, 0.2, 0.26, 0.75, 0, paint);
      pen.dot({ x: 0, y: -0.45 }, 0.48, paint);
      pen.dot({ x: -0.38, y: 0 }, 0.42, paint);
      pen.dot({ x: 0.38, y: 0 }, 0.42, paint);
      break;
    case 'purple':
      pen.box(-0.9, -0.65, 1.8, 1.3, 0.15, paint);
      pen.shape([[-0.25, -0.38], [0.42, 0], [-0.25, 0.38]], ground);
  }
  ctx.restore();
}
