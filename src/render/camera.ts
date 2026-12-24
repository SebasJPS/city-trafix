import type { Area } from '../sim/growth';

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
