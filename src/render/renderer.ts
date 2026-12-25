import { ACCIDENT_S, CAR_LEN, GRID_H, GRID_W, PIN_LIMIT } from '../sim/config';
import type { Game } from '../sim/game';
import type { Area, Building } from '../sim/growth';
import { signalShows } from '../sim/junctions';
import { DIRS, DX, DY, laneDir, laneFrom, laneOf, type Network, opposite, reverse } from '../sim/network';
import type { Color, Control, Dir, LaneId, NodeId } from '../sim/types';
import {
  type Camera,
  cityView,
  clampCamera,
  edgeMarker,
  fitCamera,
  type Insets,
  keepVisible,
  zoomAt,
} from './camera';
import { carPose, centerOf, LANE_OFFSET, type Point, rightOf } from './pose';
import { GROUND, INK, MARK, PAINT, PAINT_DARK, ROAD, ROAD_EDGE, SIGNAL } from './theme';

export interface Selection {
  node: NodeId | null;
  lane: LaneId | null;
  roadPreview: [NodeId, NodeId] | null;
  /** Werkzeug, das eigene Stücke hervorhebt, beim Bauen auch das Raster */
  tool: 'road' | 'widen' | null;
}

const ROAD_W = 0.62;
const WIDE_W = 0.92;
/** Abstand der Linie zwischen den zwei Spuren einer Richtung von der Mitte */
const TRACK_LINE = 0.225;
const DRIVE_W = 0.4;
/** Grösster Massstab in Pixeln pro Feld */
const MAX_SCALE = 80;
/** Näher als so beim Ausschnitt der ganzen Stadt gilt als ganz herausgezoomt. */
const FIT_TOLERANCE = 1.01;
const ALL_NODES = Array.from({ length: GRID_W * GRID_H }, (_, n) => n);

export class Renderer {
  camera: Camera = { scale: 1, ox: 0, oy: 0 };
  insets: Insets = { top: 0, bottom: 0 };
  /** Kreuzung, die trotz eines Panels von unten sichtbar bleiben soll */
  focus: { node: NodeId; bottom: number } | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private shown: Area | null = null;
  private fitted: Camera = this.camera;
  /** Vom Spieler gewählter Ausschnitt, null folgt der Stadt. */
  private chosen: Camera | null = null;
  /** Läuft nach «Ganze Stadt» sanft zum ganzen Ausschnitt zurück. */
  private returning = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  /** Vergisst den Ausschnitt, damit ein neues Spiel nicht langsam heranzoomt. */
  resetView(): void {
    this.shown = null;
    this.chosen = null;
    this.returning = false;
  }

  get zoomed(): boolean {
    return this.chosen !== null && !this.returning;
  }

  /** Ohne `at` zoomt es um die Bildmitte. */
  zoom(factor: number, at: Point = { x: this.width / 2, y: this.height / 2 }): void {
    const min = this.fitted.scale;
    const next = zoomAt(this.chosen ?? this.fitted, at, factor, min, Math.max(min, MAX_SCALE));
    this.chosen = next.scale > min * FIT_TOLERANCE ? next : null;
    this.returning = false;
  }

  pan(dx: number, dy: number): void {
    if (!this.chosen) return;
    this.chosen = { ...this.chosen, ox: this.chosen.ox + dx, oy: this.chosen.oy + dy };
    this.returning = false;
  }

  showAll(): void {
    this.returning = this.chosen !== null;
  }

  draw(game: Game, sel: Selection, lag = 0): void {
    this.follow(cityView(game.net));
    const { ctx, camera } = this;
    const dpr = this.canvas.width / Math.max(1, this.width);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const s = camera.scale * dpr;
    ctx.setTransform(s, 0, 0, s, camera.ox * dpr, camera.oy * dpr);

    if (sel.tool === 'road') this.drawGrid(game);
    this.drawRoads(game.net);
    if (sel.tool) this.drawOwnRoads(game, sel.tool);
    this.drawMarkings(game.net);
    this.drawSelection(game.net, sel);
    this.drawOneWays(game.net);
    this.drawControls(game);
    this.drawCars(game, lag);
    this.drawIncidents(game, lag);
    for (const b of game.buildings) if (b.kind === 'house') this.drawHouse(b);
    for (const d of game.destinations) this.drawDestination(d.building, d.pins, d.overflow, game.time);
    if (this.chosen) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawEdgeMarkers(game);
    }
  }

  /** Zoomt sanft mit der wachsenden Stadt hinaus. */
  private follow(target: Area): void {
    const now = this.shown ?? target;
    const near = (a: number, b: number) => (Math.abs(b - a) < 0.005 ? b : a + (b - a) * 0.04);
    this.shown = {
      x0: near(now.x0, target.x0),
      y0: near(now.y0, target.y0),
      x1: near(now.x1, target.x1),
      y1: near(now.y1, target.y1),
    };
    this.fitted = fitCamera(this.width, this.height, this.shown, this.insets);
    if (this.chosen && this.returning) {
      const { chosen, fitted } = this;
      const step = (a: number, b: number) => a + (b - a) * 0.2;
      this.chosen = {
        scale: step(chosen.scale, fitted.scale),
        ox: step(chosen.ox, fitted.ox),
        oy: step(chosen.oy, fitted.oy),
      };
      if (this.chosen.scale <= fitted.scale * FIT_TOLERANCE) this.chosen = null;
    } else if (this.chosen) {
      this.chosen = clampCamera(this.chosen, this.width, this.height, this.shown, this.insets);
    }
    if (!this.chosen) this.returning = false;
    const base = this.chosen ?? this.fitted;
    this.camera = this.focus
      ? keepVisible(base, centerOf(this.focus.node), this.insets.top + 24, this.focus.bottom)
      : base;
  }

  /** Pfeile am Bildrand zu Unfällen und überlaufenden Zielen ausserhalb des Bildes. */
  private drawEdgeMarkers(game: Game): void {
    const { ctx } = this;
    const view = { w: this.width, h: this.height, insets: this.insets };
    for (const n of game.accidents.active.keys()) {
      const m = edgeMarker(this.camera, centerOf(n), view);
      if (!m) continue;
      this.polygon({ x: m.x + Math.cos(m.angle) * 20, y: m.y + Math.sin(m.angle) * 20 }, 3, 9, INK, m.angle);
      this.dot(m, 17, ROAD);
      this.burst(m, 14);
    }
    for (const { building, overflow } of game.destinations) {
      const m = overflow > 0 ? edgeMarker(this.camera, centerOf(building.node), view) : null;
      if (!m) continue;
      const tip = { x: m.x + Math.cos(m.angle) * 22, y: m.y + Math.sin(m.angle) * 22 };
      this.polygon(tip, 3, 9, PAINT_DARK[building.color], m.angle);
      this.dot(m, 19, ROAD);
      this.dot(m, 15, PAINT[building.color]);
      this.symbol(building.color, m, 7, ROAD);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 17, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * overflow);
      ctx.strokeStyle = SIGNAL.red;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  // --- Strassen ---

  private drawRoads(net: Network): void {
    const streets = new Path2D();
    const wide = new Path2D();
    const drives = new Path2D();
    for (const n of ALL_NODES) {
      if (net.isStreet(n)) {
        const arms = net.streetArms(n);
        const broad = arms.filter((d) => net.isWide(laneOf(n, d)));
        if (broad.length < arms.length) addStreetTile(streets, arms, centerOf(n));
        if (broad.length > 0) addStreetTile(wide, broad, centerOf(n));
      }
      if (net.isBuilding(n)) {
        const c = centerOf(n);
        for (const d of net.drivewayArms(n)) {
          drives.moveTo(c.x, c.y);
          drives.lineTo(c.x + DX[d], c.y + DY[d]);
        }
      }
    }
    const { ctx } = this;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.translate(0, 0.05);
    this.stroke(streets, ROAD_EDGE, ROAD_W + 0.08);
    this.stroke(wide, ROAD_EDGE, WIDE_W + 0.08);
    this.stroke(drives, ROAD_EDGE, DRIVE_W + 0.08);
    ctx.restore();
    this.stroke(drives, ROAD, DRIVE_W);
    this.stroke(streets, ROAD, ROAD_W);
    this.stroke(wide, ROAD, WIDE_W);
  }

  /** Mittellinie und Spurlinien der breiten Strassen, an Kreuzungen unterbrochen. */
  private drawMarkings(net: Network): void {
    const middle = new Path2D();
    const between = new Path2D();
    for (const n of ALL_NODES) {
      const arms = net.streetArms(n).filter((d) => net.isWide(laneOf(n, d)));
      if (arms.length === 0) continue;
      const c = centerOf(n);
      if (arms.length === 2 && net.streetArms(n).length === 2) {
        addStreetTile(middle, arms, c);
        if (arms[1] !== opposite(arms[0]!)) continue; // Spurlinien enden vor der Kurve
      }
      for (const d of arms) {
        const r = rightOf(d);
        for (const side of [-TRACK_LINE, TRACK_LINE]) {
          const from = net.isJunction(n) ? 0.48 : 0;
          between.moveTo(c.x + DX[d] * from + r.x * side, c.y + DY[d] * from + r.y * side);
          between.lineTo(c.x + DX[d] * 0.5 + r.x * side, c.y + DY[d] * 0.5 + r.y * side);
        }
      }
    }
    const { ctx } = this;
    ctx.save();
    ctx.lineCap = 'butt';
    this.stroke(middle, ROAD_EDGE, 0.035);
    ctx.setLineDash([0.14, 0.22]);
    this.stroke(between, ROAD_EDGE, 0.025);
    ctx.restore();
  }

  private stroke(path: Path2D, color: string, width: number): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke(path);
  }

  private line(a: Point, b: Point, color: string, width: number): void {
    const p = new Path2D();
    p.moveTo(a.x, a.y);
    p.lineTo(b.x, b.y);
    this.stroke(p, color, width);
  }

  private dot(p: Point, r: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
    this.ctx.fill();
  }

  private drawGrid(game: Game): void {
    const { x0, y0, x1, y1 } = cityView(game.net);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) this.dot({ x: x + 0.5, y: y + 0.5 }, 0.05, ROAD_EDGE);
    }
  }

  private drawOwnRoads(game: Game, tool: 'road' | 'widen'): void {
    for (const n of ALL_NODES) {
      for (const d of game.net.streetArms(n)) {
        if (d !== 1 && d !== 2) continue;
        const m = n + DX[d] + DY[d] * GRID_W;
        const own = tool === 'road' ? game.isOwnRoad(n, m) : game.isOwnWide(laneOf(n, d));
        if (own) this.line(centerOf(n), centerOf(m), '#cfe3ee', ROAD_W * 0.6);
      }
    }
  }

  private drawSelection(net: Network, sel: Selection): void {
    if (sel.lane !== null && net.hasLane(sel.lane)) {
      const p = new Path2D();
      for (const l of net.segment(sel.lane)) {
        const [a, d] = [centerOf(laneFrom(l)), laneDir(l)];
        p.moveTo(a.x, a.y);
        p.lineTo(a.x + DX[d], a.y + DY[d]);
      }
      this.stroke(p, 'rgba(59,130,184,0.22)', net.isWide(sel.lane) ? WIDE_W : ROAD_W);
    }
    if (sel.node !== null) this.dot(centerOf(sel.node), 0.5, 'rgba(59,130,184,0.25)');
    if (sel.roadPreview) {
      const [a, b] = sel.roadPreview;
      const color = net.canAddStreet(a, b) ? 'rgba(59,130,184,0.5)' : 'rgba(224,72,62,0.4)';
      this.line(centerOf(a), centerOf(b), color, ROAD_W * 0.8);
    }
  }

  private drawOneWays(net: Network): void {
    for (const n of ALL_NODES) {
      for (const d of net.streetArms(n)) {
        const l = laneOf(n, d);
        if (!net.isOpen(reverse(l))) this.drawArrow(centerOf(n), d);
      }
    }
  }

  private drawArrow(from: Point, d: Dir): void {
    this.arrowHead({ x: from.x + DX[d] / 2, y: from.y + DY[d] / 2 }, d, '#5b7f95');
  }

  private arrowHead(at: Point, d: Dir, color: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(((d - 1) * Math.PI) / 2);
    const p = new Path2D('M-0.1 -0.13 L0.08 0 L-0.1 0.13');
    this.stroke(p, color, 0.07);
    ctx.restore();
  }

  // --- Regeln ---

  private drawControls(game: Game): void {
    for (const n of ALL_NODES) {
      if (game.net.isJunction(n)) {
        this.drawControl(game.net, n, game.controlAt(n), game.time);
      }
    }
  }

  private drawControl(net: Network, n: NodeId, c: Control, time: number): void {
    const o = centerOf(n);
    if (c.kind === 'roundabout') {
      this.dot(o, net.hasWideArm(n) ? 0.62 : 0.5, ROAD);
      this.dot(o, 0.16, ROAD_EDGE);
      this.dot({ x: o.x, y: o.y - 0.02 }, 0.13, '#a8c39a');
      return;
    }
    if (c.kind === 'police') {
      const { a, b } = this.stopLine(net, n, c.arm);
      this.line(a, b, SIGNAL.green, 0.1);
      this.arrowHead({ x: o.x + DX[c.arm] * 0.16, y: o.y + DY[c.arm] * 0.16 }, opposite(c.arm), SIGNAL.green);
      return;
    }
    if (c.kind === 'rightOfWay' && c.stops.length === 0) {
      this.dot(o, 0.06, ROAD_EDGE);
      return;
    }
    for (const arm of net.streetArms(n)) {
      const line = this.stopLine(net, n, arm);
      if (c.kind === 'signal') {
        const shows = signalShows(c, time, arm);
        this.line(line.a, line.b, SIGNAL[shows], 0.07);
        this.dot(line.sign, 0.14, INK);
        this.dot(line.sign, 0.09, SIGNAL[shows]);
      } else if (c.kind === 'priority') {
        if (c.main.includes(arm)) {
          this.polygon(line.sign, 4, 0.16, ROAD, 0);
          this.polygon(line.sign, 4, 0.11, SIGNAL.yellow, 0);
        } else {
          this.dashedLine(line.a, line.b);
          this.polygon(line.sign, 3, 0.16, SIGNAL.red, Math.PI / 2);
          this.polygon(line.sign, 3, 0.09, ROAD, Math.PI / 2);
        }
      } else if (c.kind === 'rightOfWay' && c.stops.includes(arm)) {
        this.line(line.a, line.b, SIGNAL.red, 0.07);
        this.polygon(line.sign, 8, 0.15, ROAD, Math.PI / 8);
        this.polygon(line.sign, 8, 0.12, SIGNAL.red, Math.PI / 8);
      }
    }
  }

  /** Haltelinie auf der rechten Seite eines Arms und der Platz für das Schild daneben. */
  private stopLine(net: Network, n: NodeId, arm: Dir): { a: Point; b: Point; sign: Point } {
    const o = centerOf(n);
    const r = rightOf(opposite(arm));
    const out = net.reach(n, arm) + 0.145;
    const at = (side: number): Point => ({
      x: o.x + DX[arm] * out + r.x * side,
      y: o.y + DY[arm] * out + r.y * side,
    });
    const wide = net.isWide(laneOf(n, arm));
    const [from, to, sign] = wide ? [0.05, 0.4, 0.58] : [LANE_OFFSET - 0.09, LANE_OFFSET + 0.09, 0.44];
    return { a: at(from), b: at(to), sign: at(sign) };
  }

  private dashedLine(a: Point, b: Point): void {
    this.ctx.save();
    this.ctx.lineCap = 'butt';
    this.ctx.setLineDash([0.05, 0.04]);
    this.line(a, b, MARK, 0.06);
    this.ctx.restore();
  }

  private polygon(p: Point, sides: number, r: number, color: string, turn: number): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = turn + (i * 2 * Math.PI) / sides;
      ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    }
    ctx.fill();
  }

  // --- Unfälle und Polizei ---

  /** Warnzeichen, Unfälle und Streifen, über den Autos, damit sie im Stau nicht verschwinden. */
  private drawIncidents(game: Game, lag: number): void {
    for (const n of ALL_NODES) {
      if (!game.net.isJunction(n)) continue;
      const o = centerOf(n);
      const accident = game.accidents.at(n);
      if (accident) {
        const [a, b] = [carPose(game.net, accident.cars[0], lag), carPose(game.net, accident.cars[1], lag)];
        this.countdown(o, accident.left / ACCIDENT_S);
        this.burst({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 0.24);
      } else if (game.accidents.isDangerous(n)) {
        this.warningSign({ x: o.x + 0.52, y: o.y - 0.52 }, 0.32 + 0.025 * Math.sin(game.time * 5));
      }
      if (game.police.isAt(n)) this.policeCar({ x: o.x - 0.5, y: o.y + 0.52 }, game.time);
    }
  }

  private countdown(o: Point, share: number): void {
    const { ctx } = this;
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(o.x, o.y, 0.72, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(51,48,43,0.14)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(o.x, o.y, 0.72, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * share);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  private burst(p: Point, r: number): void {
    const { ctx } = this;
    for (const [size, color] of [
      [r, SIGNAL.red],
      [r * 0.55, SIGNAL.yellow],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const reach = i % 2 === 0 ? size : size * 0.6;
        ctx.lineTo(p.x + Math.cos(a) * reach, p.y + Math.sin(a) * reach);
      }
      ctx.fill();
    }
  }

  private warningSign(p: Point, r: number): void {
    this.polygon(p, 3, r * 1.3, ROAD, -Math.PI / 2);
    this.polygon(p, 3, r * 1.08, SIGNAL.red, -Math.PI / 2);
    this.polygon(p, 3, r * 0.7, ROAD, -Math.PI / 2);
    this.box(p.x - r * 0.07, p.y - r * 0.36, r * 0.14, r * 0.38, r * 0.05, INK);
    this.dot({ x: p.x, y: p.y + r * 0.18 }, r * 0.09, INK);
  }

  private policeCar(p: Point, time: number): void {
    this.box(p.x - 0.24, p.y - 0.12, 0.48, 0.28, 0.08, 'rgba(90,75,50,0.25)');
    this.box(p.x - 0.24, p.y - 0.14, 0.48, 0.28, 0.08, INK);
    this.box(p.x - 0.215, p.y - 0.115, 0.43, 0.23, 0.06, ROAD);
    this.box(p.x - 0.215, p.y - 0.035, 0.43, 0.07, 0, PAINT.blue);
    const left = Math.floor(time * 2) % 2 === 0;
    this.box(p.x - 0.05, p.y - 0.12, 0.1, 0.12, 0.02, left ? SIGNAL.red : PAINT_DARK.red);
    this.box(p.x - 0.05, p.y, 0.1, 0.12, 0.02, left ? PAINT_DARK.blue : PAINT.blue);
  }

  // --- Autos und Gebäude ---

  private drawCars(game: Game, lag: number): void {
    const { ctx } = this;
    for (const car of game.traffic.cars) {
      const p = carPose(game.net, car, lag);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      this.box(-CAR_LEN / 2, -0.065, CAR_LEN, 0.13, 0.04, PAINT[car.color]);
      this.box(0.01, -0.05, 0.05, 0.1, 0.02, PAINT_DARK[car.color]);
      ctx.restore();
    }
  }

  private box(x: number, y: number, w: number, h: number, r: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, r);
    this.ctx.fill();
  }

  private drawHouse(b: Building): void {
    const c = centerOf(b.node);
    this.box(c.x - 0.28, c.y - 0.2, 0.56, 0.52, 0.12, 'rgba(90,75,50,0.18)');
    this.box(c.x - 0.28, c.y - 0.28, 0.56, 0.56, 0.12, PAINT_DARK[b.color]);
    this.box(c.x - 0.28, c.y - 0.28, 0.56, 0.48, 0.12, PAINT[b.color]);
    this.symbol(b.color, { x: c.x, y: c.y - 0.04 }, 0.1, 'rgba(255,255,255,0.85)');
  }

  private drawDestination(b: Building, pins: number, overflow: number, time: number): void {
    const { ctx } = this;
    const c = centerOf(b.node);
    const alarm = overflow > 0 && pins > PIN_LIMIT;
    this.box(c.x - 0.42, c.y - 0.32, 0.84, 0.8, 0.2, 'rgba(90,75,50,0.2)');
    this.box(c.x - 0.42, c.y - 0.42, 0.84, 0.84, 0.2, PAINT_DARK[b.color]);
    this.box(c.x - 0.42, c.y - 0.42, 0.84, 0.76, 0.2, PAINT[b.color]);
    this.dot({ x: c.x, y: c.y - 0.04 }, 0.24, ROAD);
    this.symbol(b.color, { x: c.x, y: c.y - 0.04 }, 0.13, PAINT[b.color]);
    if (overflow > 0) {
      const pulse = alarm ? 0.03 * Math.sin(time * 6) : 0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.62 + pulse, 0, 2 * Math.PI);
      ctx.strokeStyle = 'rgba(51,48,43,0.12)';
      ctx.lineWidth = 0.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.62 + pulse, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * overflow);
      ctx.strokeStyle = SIGNAL.red;
      ctx.stroke();
    }
    this.drawPins(c, pins);
  }

  /** Fahrtwünsche als Punkte über dem Ziel, über dem Limit werden sie rot. */
  private drawPins(c: Point, pins: number): void {
    const shown = Math.min(pins, 12);
    for (let i = 0; i < shown; i++) {
      const row = Math.floor(i / 6);
      const inRow = Math.min(6, shown - row * 6);
      const p = { x: c.x + ((i % 6) - (inRow - 1) / 2) * 0.16, y: c.y - 0.56 - row * 0.16 };
      this.dot(p, 0.075, ROAD);
      this.dot(p, 0.055, i >= PIN_LIMIT ? SIGNAL.red : INK);
    }
  }

  /** Jede Farbe hat eine eigene Form, damit sie auch ohne Farbsehen erkennbar ist. */
  private symbol(color: Color, c: Point, r: number, paint: string): void {
    switch (color) {
      case 'red':
        return this.dot(c, r * 0.9, paint);
      case 'blue':
        return this.box(c.x - r * 0.8, c.y - r * 0.8, r * 1.6, r * 1.6, r * 0.2, paint);
      case 'yellow':
        return this.polygon({ x: c.x, y: c.y + r * 0.15 }, 3, r * 1.15, paint, -Math.PI / 2);
      case 'green':
        return this.polygon(c, 4, r * 1.15, paint, 0);
      case 'purple':
        this.box(c.x - r, c.y - r * 0.32, r * 2, r * 0.64, r * 0.2, paint);
        return this.box(c.x - r * 0.32, c.y - r, r * 0.64, r * 2, r * 0.2, paint);
    }
  }
}

/** Kurven rund, alles andere gerade von der Mitte zum Rand. */
function addStreetTile(path: Path2D, arms: readonly Dir[], c: Point): void {
  const edge = (d: Dir): Point => ({ x: c.x + DX[d] / 2, y: c.y + DY[d] / 2 });
  if (arms.length === 2 && arms[1] !== opposite(arms[0]!)) {
    const [a, b] = [edge(arms[0]!), edge(arms[1]!)];
    path.moveTo(a.x, a.y);
    path.quadraticCurveTo(c.x, c.y, b.x, b.y);
    return;
  }
  for (const d of DIRS) {
    if (!arms.includes(d)) continue;
    const e = edge(d);
    path.moveTo(c.x, c.y);
    path.lineTo(e.x, e.y);
  }
}
