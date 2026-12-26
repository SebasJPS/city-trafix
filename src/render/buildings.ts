import { PIN_LIMIT } from '../sim/config';
import type { Color } from '../sim/types';
import type { Pen } from './pen';
import type { Point } from './pose';
import { chance } from './scenery';
import { type Corner, lift, square, up, walls } from './solid';
import { INK, LINE, PAINT, SHADOW, shade, SIGNAL, SYMBOL, WALL, WINDOW } from './theme';
import type { Waiting } from './waiting';

const HOUSE = { r: 0.26, wall: 0.17, roof: 0.22, eave: 0.31 } as const;
const SHOP_R = 0.4;
/** Höhe der Ziele. Höhere würden die Strasse dahinter verdecken. */
const SHOP_H: Record<Color, number> = { green: 0.18, blue: 0.3, red: 0.42, yellow: 0.5, purple: 0.62 };

/** Schatten auf der Wiese, nach rechts */
export function drawBuildingShadow(pen: Pen, kind: 'house' | 'dest', color: Color, { x, y }: Point): void {
  const [r, h] = kind === 'house' ? [HOUSE.r, HOUSE.wall + HOUSE.roof / 2] : [SHOP_R, SHOP_H[color]];
  const [dx, dy] = [h * 0.8, h * 0.2];
  pen.shape(
    [[x - r, y + r], [x - r, y - r], [x + r, y - r], [x + r + dx, y - r + dy], [x + r + dx, y + r + dy], [x + r, y + r]],
    SHADOW,
  );
}

/** Kleines Haus mit Giebeldach in der Farbe seines Ziels. Der First zeigt je nach Feld in eine der zwei Richtungen. */
export function drawHouse(pen: Pen, color: Color, { x, y }: Point): void {
  const { r, wall, roof, eave } = HOUSE;
  const paint = PAINT[color];
  const turned = chance(Math.floor(x), Math.floor(y), 7) < 0.5;
  /** `along` läuft auf dem First, `out` quer dazu nach vorne. */
  const at = (along: number, out: number, h: number): Corner => up(pen, turned ? [x + out, y + along] : [x + along, y + out], h);
  walls(pen, x, y, r, wall, WALL);
  // Giebel über der Wand, die quer zum First steht
  pen.shape([at(r, -r, wall), at(r, r, wall), at(r, 0, wall + roof)], shade(WALL, turned ? -0.05 : -0.19));
  const slope = (side: number, color: string) =>
    pen.shape([at(-eave, side * eave, wall), at(eave, side * eave, wall), at(eave, 0, wall + roof), at(-eave, 0, wall + roof)], color);
  slope(-1, shade(paint, 0.28));
  slope(1, turned ? shade(paint, -0.14) : paint);
  // Das Zeichen liegt auf der vorderen Dachfläche.
  const { ctx } = pen;
  const middle = at(0, eave / 2, wall + roof / 2);
  // Die Dachfläche von der Traufe zum First, geteilt durch ihre Tiefe
  const [side, down] = [(roof * pen.rise) / eave, 1 + (roof * pen.rise) / eave];
  ctx.save();
  if (turned) ctx.transform(0, -1, down, side, middle[0], middle[1]);
  else ctx.transform(1, 0, side, down, middle[0], middle[1]);
  drawPictogram(pen, color, { x: 0, y: 0 }, 0.13, SYMBOL[color], paint);
  ctx.restore();
}

/** Ziel als Gebäude mit Fenstern, auf dem Dach sein Zeichen. */
export function drawShop(pen: Pen, color: Color, { x, y }: Point): void {
  const [r, h, paint] = [SHOP_R, SHOP_H[color], PAINT[color]];
  walls(pen, x, y, r, h, WALL);
  for (let z = 0.08; z < h - 0.12; z += 0.17) {
    for (const u of [-0.24, 0, 0.24]) {
      const pane = (from: Corner, to: Corner, color: string) => pen.shape([up(pen, from, z), up(pen, to, z), up(pen, to, z + 0.09), up(pen, from, z + 0.09)], color);
      pane([x + u - 0.075, y + r], [x + u + 0.075, y + r], WINDOW);
      pane([x + r, y + u - 0.075], [x + r, y + u + 0.075], shade(WINDOW, -0.16));
    }
  }
  // Dachkante, damit die Farbe auch von der Seite zu sehen ist
  const [edgeX, edgeY] = up(pen, [x, y], h - 0.07);
  walls(pen, edgeX, edgeY, r + 0.02, 0.07, paint);
  pen.shape(lift(pen, square(x, y, r + 0.02), h), paint);
  const [topX, topY] = up(pen, [x, y], h);
  drawPictogram(pen, color, { x: topX, y: topY }, 0.27, SYMBOL[color], paint);
}

const LEVEL_PAINT = { calm: INK, busy: '#ff951a', over: SIGNAL.red } as const;

/** Füllt sich mit jeder wartenden Fahrt. Sie steht vor dem Ziel mit der Mitte `c`. */
export function drawWaitBar(pen: Pen, c: Point, w: Waiting): void {
  pen.upright(barAt(c), () => {
    pen.box(-0.42, -0.08, 0.84, 0.16, 0.08, LINE);
    if (w.filled > 0) pen.box(-0.39, -0.05, Math.max(0.1, (0.78 * w.filled) / PIN_LIMIT), 0.1, 0.05, LEVEL_PAINT[w.level]);
  });
}

/** Bodenpunkt unter der Mitte der Warteleiste, an der vorderen Hausecke, damit sie nicht auf die Strasse ragt */
export const barAt = (c: Point): Point => ({ x: c.x + 0.37, y: c.y + 0.37 });

/** Roter Boden um ein überfülltes Ziel, er pulsiert. */
export function drawAlarm(pen: Pen, { x, y }: Point, time: number): void {
  const r = 0.56 + 0.05 * Math.sin(time * 6);
  pen.box(x - r, y - r, 2 * r, 2 * r, 0.14, SIGNAL.red);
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
