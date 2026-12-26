import { CAR_LEN } from '../sim/config';
import type { Color } from '../sim/types';
import type { Pen } from './pen';
import type { Point } from './pose';
import { type Corner, lift } from './solid';
import { INK, LINE, PAINT, shade } from './theme';

type Pose = Point & { angle: number };

const GLASS = '#34405a';
const TONES = Object.fromEntries(
  Object.entries(PAINT).map(([color, paint]) => [color, { side: shade(paint, -0.3), top: paint, roof: shade(paint, 0.35) }]),
) as Record<Color, { side: string; top: string; roof: string }>;

/** Körper aus gestapelten Umrissen. Bei so flachen Autos sieht man die Stufen nicht. */
function body(pen: Pen, p: Pose, length: number, width: number, tone: { side: string; top: string; roof: string }): void {
  const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
  const outline = (from: number, to: number, half: number): Corner[] =>
    ([[from, -half], [to, -half], [to, half], [from, half]] as const).map(([u, v]) => [p.x + u * cos - v * sin, p.y + u * sin + v * cos]);
  const [l, w] = [length / 2, width / 2];
  const base = outline(-l, l, w);
  pen.shape(outline(-l - 0.01, l + 0.03, w + 0.025), 'rgba(20,28,40,0.32)');
  for (const h of [0.015, 0.035, 0.055]) pen.shape(lift(pen, base, h), tone.side);
  pen.shape(lift(pen, base, 0.07), tone.top);
  const cabin = outline(-l * 0.62, l * 0.35, w * 0.8);
  for (const h of [0.085, 0.105]) pen.shape(lift(pen, cabin, h), GLASS);
  pen.shape(lift(pen, cabin, 0.12), tone.roof);
}

export const drawCar = (pen: Pen, p: Pose, color: Color): void => body(pen, p, CAR_LEN, 0.17, TONES[color]);

/** Streifenwagen mit Blaulicht, etwas grösser als die anderen Autos */
export function drawPoliceCar(pen: Pen, p: Point, time: number): void {
  body(pen, { ...p, angle: 0 }, 0.46, 0.27, { side: PAINT.blue, top: LINE, roof: LINE });
  const left = Math.floor(time * 2) % 2 === 0;
  pen.upright({ x: p.x - 0.15, y: p.y - 0.12 }, () => {
    pen.box(-0.11, -0.07, 0.22, 0.1, 0.03, INK);
    pen.box(-0.09, -0.055, 0.085, 0.07, 0.02, left ? '#ff4b4b' : '#7a2a30');
    pen.box(0.005, -0.055, 0.085, 0.07, 0.02, left ? '#1d3f7a' : '#4aa3ff');
  });
}
