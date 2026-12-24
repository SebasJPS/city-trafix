import { GRID_H, GRID_W, START_AREA } from '../sim/config';
import type { Area } from '../sim/growth';
import { type Network, nodeX, nodeY } from '../sim/network';
import type { Point } from './pose';

/** Bildschirm = Welt * scale + Versatz, in CSS-Pixeln. */
export interface Camera {
  scale: number;
  ox: number;
  oy: number;
}

export interface Insets {
  top: number;
  bottom: number;
}

const MARGIN = 8;

/** Zeigt die ganze Fläche möglichst gross und zentriert. */
export function fitCamera(w: number, h: number, area: Area, insets: Insets = { top: 0, bottom: 0 }): Camera {
  const cols = area.x1 - area.x0 + 1;
  const rows = area.y1 - area.y0 + 1;
  const innerH = h - insets.top - insets.bottom;
  const scale = Math.max(1, Math.min((w - 2 * MARGIN) / cols, (innerH - 2 * MARGIN) / rows));
  return {
    scale,
    ox: w / 2 - (area.x0 + cols / 2) * scale,
    oy: insets.top + innerH / 2 - (area.y0 + rows / 2) * scale,
  };
}

export const toWorld = (c: Camera, px: number, py: number) => ({
  x: (px - c.ox) / c.scale,
  y: (py - c.oy) / c.scale,
});

export const toScreen = (c: Camera, x: number, y: number) => ({
  x: x * c.scale + c.ox,
  y: y * c.scale + c.oy,
});

/** Ändert den Massstab, der Punkt `at` auf dem Bildschirm bleibt stehen. */
export function zoomAt(c: Camera, at: Point, factor: number, min: number, max: number): Camera {
  const scale = Math.min(max, Math.max(min, c.scale * factor));
  const world = toWorld(c, at.x, at.y);
  return { scale, ox: at.x - world.x * scale, oy: at.y - world.y * scale };
}

/** Hält die Fläche im Bild. Eine Richtung, die ganz hineinpasst, wird zentriert. */
export function clampCamera(c: Camera, w: number, h: number, area: Area, insets: Insets): Camera {
  const clamp = (offset: number, from: number, to: number, lo: number, hi: number) => {
    const min = hi - to * c.scale;
    const max = lo - from * c.scale;
    return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, offset));
  };
  return {
    scale: c.scale,
    ox: clamp(c.ox, area.x0, area.x1 + 1, MARGIN, w - MARGIN),
    oy: clamp(c.oy, area.y0, area.y1 + 1, insets.top + MARGIN, h - insets.bottom - MARGIN),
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

/** Ausschnitt um die gebaute Stadt mit einem Feld Rand, nie kleiner als die Startfläche. */
export function cityView(net: Network): Area {
  const view = { ...START_AREA };
  for (let n = 0; n < GRID_W * GRID_H; n++) {
    if (!net.isStreet(n) && !net.isBuilding(n)) continue;
    view.x0 = Math.min(view.x0, Math.max(0, nodeX(n) - 1));
    view.y0 = Math.min(view.y0, Math.max(0, nodeY(n) - 1));
    view.x1 = Math.max(view.x1, Math.min(GRID_W - 1, nodeX(n) + 1));
    view.y1 = Math.max(view.y1, Math.min(GRID_H - 1, nodeY(n) + 1));
  }
  return view;
}
