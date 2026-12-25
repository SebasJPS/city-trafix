import { PIN_LIMIT } from '../sim/config';
import type { Color } from '../sim/types';
import type { Pen } from './pen';
import type { Point } from './pose';
import { GLASS, INK, LINE, PAINT, PAINT_DARK, SHADE, SIGNAL, WALL, WOOD } from './theme';
import type { Waiting } from './waiting';

/** Beide Gebäude bleiben in ihrem Feld, sonst verdeckten sie Autos auf der Strasse dahinter. */
export function drawHouse(pen: Pen, color: Color, { x, y }: Point): void {
  pen.ellipse({ x: x + 0.04, y: y + 0.34 }, 0.36, 0.1, SHADE);
  pen.box(x - 0.26, y - 0.05, 0.52, 0.39, 0.02, WALL);
  pen.box(x - 0.06, y + 0.1, 0.12, 0.24, 0.01, WOOD);
  pen.box(x - 0.21, y + 0.08, 0.1, 0.11, 0.01, GLASS);
  pen.box(x + 0.11, y + 0.08, 0.1, 0.11, 0.01, GLASS);
  pen.box(x + 0.12, y - 0.44, 0.09, 0.2, 0, '#b9684a');
  const eaves = [[x + 0.335, y - 0.035], [x + 0.36, y + 0.02], [x - 0.36, y + 0.02], [x - 0.335, y - 0.035]] as const;
  pen.shape([[x - 0.2, y - 0.36], [x + 0.2, y - 0.36], ...eaves], PAINT[color]);
  pen.shape(eaves, PAINT_DARK[color]);
  drawPictogram(pen, color, { x, y: y - 0.19 }, 0.115, LINE, PAINT[color]);
}

/** Laden mit grossem Schild. Darunter ist Platz für die Warteleiste. */
export function drawShop(pen: Pen, color: Color, { x, y }: Point): void {
  pen.ellipse({ x: x + 0.03, y: y + 0.3 }, 0.48, 0.1, SHADE);
  pen.box(x - 0.42, y - 0.3, 0.84, 0.6, 0.03, WALL);
  pen.box(x - 0.42, y - 0.32, 0.84, 0.09, 0.02, PAINT_DARK[color]);
  pen.box(x - 0.34, y + 0.06, 0.2, 0.22, 0.01, GLASS);
  pen.box(x + 0.14, y + 0.06, 0.2, 0.22, 0.01, GLASS);
  pen.box(x - 0.09, y + 0.06, 0.18, 0.24, 0.01, WOOD);
  for (let i = 0; i < 8; i++) {
    pen.box(x - 0.46 + i * 0.115, y - 0.04, 0.115, 0.12, 0.03, i % 2 ? LINE : PAINT[color]);
  }
  pen.box(x - 0.25, y - 0.49, 0.5, 0.46, 0.07, PAINT_DARK[color]);
  pen.box(x - 0.22, y - 0.46, 0.44, 0.4, 0.05, PAINT[color]);
  drawPictogram(pen, color, { x, y: y - 0.26 }, 0.16, LINE, PAINT[color]);
}

const LEVEL_PAINT = { calm: INK, busy: '#ef9400', over: SIGNAL.red } as const;

/** Ein Feld pro wartende Fahrt, unter dem Ziel mit der Mitte `c`. */
export function drawWaitBar(pen: Pen, c: Point, w: Waiting): void {
  const [x, y, width, height] = [c.x - 0.46, c.y + 0.34, 0.92, 0.14];
  pen.box(x - 0.03, y - 0.03, width + 0.06, height + 0.06, 0.04, INK);
  pen.box(x, y, width, height, 0.015, LINE);
  const step = width / PIN_LIMIT;
  for (let i = 0; i < w.filled; i++) {
    pen.box(x + i * step + 0.006, y, step - 0.012, height, 0, LEVEL_PAINT[w.level]);
  }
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
