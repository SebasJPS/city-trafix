import { GRID_H, GRID_W } from '../sim/config';
import type { Area } from '../sim/growth';
import { type Network, nodeX, nodeY } from '../sim/network';
import type { Point } from './pose';

/**
 * Blickwinkel auf die Stadt: nach Osten geht es nach rechts unten, nach Süden nach links unten.
 * `x` und `y` ergeben zusammen die Länge 1, ein Feld entlang einer Strasse ist also `scale` Pixel lang.
 */
export interface Tilt {
  x: number;
  y: number;
  /** So viele Felder rückt ein Punkt in der Höhe 1 nach hinten. */
  rise: number;
}

function tiltOf(degrees: number): Tilt {
  const angle = (degrees * Math.PI) / 180;
  const [x, y] = [Math.cos(angle), Math.sin(angle)];
  // Je steiler der Blick, desto kürzer wirkt, was aufrecht steht.
  return { x, y, rise: Math.sqrt(2 * (x * x - y * y)) / (2 * y) };
}

export const SHALLOW = tiltOf(30);
/** Fürs Hochformat: die Stadt wird schmaler und füllt dafür mehr von der Höhe. */
export const STEEP = tiltOf(40);

export const tiltFor = (w: number, h: number): Tilt => (h > w ? STEEP : SHALLOW);

/** Punkt der Welt auf der schrägen Ebene, mit einem Pixel pro Feld */
const flatten = (t: Tilt, x: number, y: number): Point => ({ x: (x - y) * t.x, y: (x + y) * t.y });

/** Bildschirm = schräge Ebene * scale + Versatz, in CSS-Pixeln. */
export interface Camera {
  scale: number;
  ox: number;
  oy: number;
  tilt: Tilt;
}

export interface Insets {
  top: number;
  bottom: number;
}

/** Rechteck auf der schrägen Ebene, das im Bild sein soll */
export interface Frame {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  tilt: Tilt;
}

const MARGIN = 8;

/** Kleinstes Rechteck um eine Fläche aus Feldern */
export const frameOf = ({ x0, y0, x1, y1 }: Area, tilt: Tilt): Frame => ({
  tilt,
  x0: flatten(tilt, x0, y1 + 1).x,
  y0: flatten(tilt, x0, y0).y,
  x1: flatten(tilt, x1 + 1, y0).x,
  y1: flatten(tilt, x1 + 1, y1 + 1).y,
});

/** Zeigt die ganze Fläche möglichst gross und zentriert. */
export function fitCamera(w: number, h: number, frame: Frame, insets: Insets = { top: 0, bottom: 0 }): Camera {
  const innerH = h - insets.top - insets.bottom;
  const scale = Math.max(1, Math.min((w - 2 * MARGIN) / (frame.x1 - frame.x0), (innerH - 2 * MARGIN) / (frame.y1 - frame.y0)));
  return {
    tilt: frame.tilt,
    scale,
    ox: w / 2 - ((frame.x0 + frame.x1) / 2) * scale,
    oy: insets.top + innerH / 2 - ((frame.y0 + frame.y1) / 2) * scale,
  };
}

export const toWorld = (c: Camera, px: number, py: number): Point => {
  const across = (px - c.ox) / c.scale / c.tilt.x;
  const down = (py - c.oy) / c.scale / c.tilt.y;
  return { x: (down + across) / 2, y: (down - across) / 2 };
};

export const toScreen = (c: Camera, x: number, y: number): Point => {
  const p = flatten(c.tilt, x, y);
  return { x: p.x * c.scale + c.ox, y: p.y * c.scale + c.oy };
};

/** Ändert den Massstab, der Punkt `at` auf dem Bildschirm bleibt stehen. */
export function zoomAt(c: Camera, at: Point, factor: number, min: number, max: number): Camera {
  const scale = Math.min(max, Math.max(min, c.scale * factor));
  const grown = scale / c.scale;
  return { ...c, scale, ox: at.x - (at.x - c.ox) * grown, oy: at.y - (at.y - c.oy) * grown };
}

/** Hält die Fläche im Bild. Eine Richtung, die ganz hineinpasst, wird zentriert. */
export function clampCamera(c: Camera, w: number, h: number, frame: Frame, insets: Insets): Camera {
  const clamp = (offset: number, from: number, to: number, lo: number, hi: number) => {
    const min = hi - to * c.scale;
    const max = lo - from * c.scale;
    return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, offset));
  };
  return {
    ...c,
    ox: clamp(c.ox, frame.x0, frame.x1, MARGIN, w - MARGIN),
    oy: clamp(c.oy, frame.y0, frame.y1, insets.top + MARGIN, h - insets.bottom - MARGIN),
  };
}

const MARKER_INSET = 34;

/** Platz und Richtung eines Pfeils am Bildrand, null, wenn der Punkt zu sehen ist. */
export function edgeMarker(
  c: Camera,
  world: Point,
  view: { w: number; h: number; insets: Insets },
): (Point & { angle: number }) | null {
  const p = toScreen(c, world.x, world.y);
  const top = view.insets.top;
  const bottom = view.h - view.insets.bottom;
  if (p.x >= 0 && p.x <= view.w && p.y >= top && p.y <= bottom) return null;
  const x = Math.min(view.w - MARKER_INSET, Math.max(MARKER_INSET, p.x));
  const y = Math.min(bottom - MARKER_INSET, Math.max(top + MARKER_INSET, p.y));
  return { x, y, angle: Math.atan2(p.y - y, p.x - x) };
}

/** Schiebt den Ausschnitt senkrecht, bis der Punkt zwischen `top` und `bottom` liegt. */
export function keepVisible(c: Camera, world: { x: number; y: number }, top: number, bottom: number): Camera {
  const { y } = toScreen(c, world.x, world.y);
  const wanted = Math.max(top, Math.min(bottom, y));
  return wanted === y ? c : { ...c, oy: c.oy + wanted - y };
}

/** So viel zeigt der Ausschnitt mindestens, um die Mitte des Spielfelds. */
const startFrame = (tilt: Tilt): Frame => {
  const c = flatten(tilt, GRID_W / 2, GRID_H / 2);
  return { x0: c.x - 7, y0: c.y - 3.5, x1: c.x + 7, y1: c.y + 3.5, tilt };
};
/** Rand um die Stadt, oben mehr, weil Dächer nach oben ragen */
const BORDER = { side: 0.3, top: 0.9, bottom: 0.4 };

/** Ausschnitt um die gebaute Stadt mit etwas Rand */
export function cityFrame(net: Network, tilt: Tilt): Frame {
  const view = startFrame(tilt);
  for (let n = 0; n < GRID_W * GRID_H; n++) {
    if (!net.isStreet(n) && !net.isBuilding(n)) continue;
    const [x, y] = [nodeX(n), nodeY(n)];
    const tile = frameOf({ x0: x, y0: y, x1: x, y1: y }, tilt);
    view.x0 = Math.min(view.x0, tile.x0 - BORDER.side);
    view.y0 = Math.min(view.y0, tile.y0 - BORDER.top);
    view.x1 = Math.max(view.x1, tile.x1 + BORDER.side);
    view.y1 = Math.max(view.y1, tile.y1 + BORDER.bottom);
  }
  return view;
}
