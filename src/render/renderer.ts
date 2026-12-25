import { ACCIDENT_S, CAR_LEN, GRID_H, GRID_W } from '../sim/config';
import type { Destination, Game } from '../sim/game';
import type { Area } from '../sim/growth';
import { signalShows } from '../sim/junctions';
import { DIRS, DX, DY, laneDir, laneFrom, laneOf, type Network, nodeAt, opposite, reverse } from '../sim/network';
import type { Control, Dir, LaneId, NodeId } from '../sim/types';
import { drawHouse, drawPictogram, drawShop, drawWaitBar } from './buildings';
import {
  type Camera,
  cityView,
  clampCamera,
  edgeMarker,
  fitCamera,
  type Insets,
  keepVisible,
  toScreen,
  zoomAt,
} from './camera';
import { Pen } from './pen';
import { carPose, centerOf, LANE_OFFSET, type Point, rightOf } from './pose';
import { drawGrass, drawPlants, type Plant, plantsAt } from './scenery';
import { ASPHALT, GRASS, INK, KERB, LINE, MIDDLE, PAINT, PAINT_DARK, PAPER, PATH, POLE, SIGNAL } from './theme';
import { type Waiting, waiting } from './waiting';

export interface Selection {
  node: NodeId | null;
  lane: LaneId | null;
  roadPreview: [NodeId, NodeId] | null;
  /** Werkzeug, das eigene Stücke hervorhebt, beim Bauen auch das Raster */
  tool: 'road' | 'widen' | null;
}

/** Unter so vielen Pixeln pro Feld werden Schilder und Zahlen vergrössert. */
const SMALL_SCALE = 28;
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
  private readonly pen: Pen;
  /** Unbewegtes unter und über den Autos, neu gezeichnet nur bei Änderungen */
  private readonly ground = new Layer();
  private readonly roofs = new Layer();
  private still: { net: Network; version: number; view: string } | null = null;
  private width = 0;
  private height = 0;
  private shown: Area | null = null;
  private fitted: Camera = this.camera;
  /** Vom Spieler gewählter Ausschnitt, null folgt der Stadt. */
  private chosen: Camera | null = null;
  /** Läuft nach «Ganze Stadt» sanft zum ganzen Ausschnitt zurück. */
  private returning = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pen = new Pen(canvas.getContext('2d')!);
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
    const { ctx } = this.pen;
    this.drawStill(game);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.ground.canvas, 0, 0);
    this.toWorld(ctx);

    if (sel.tool === 'road') this.drawGrid(game);
    if (sel.tool) this.drawOwnRoads(game, sel.tool);
    this.drawSelection(game.net, sel);
    this.drawOneWays(game.net);
    this.drawControls(game, 'line');
    this.drawCars(game, lag);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.roofs.canvas, 0, 0);
    this.toWorld(ctx);
    this.drawControls(game, 'sign');
    this.drawIncidents(game, lag);
    for (const d of game.destinations) this.drawWaiting(d, game.time);
    if (this.chosen) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.drawEdgeMarkers(game);
    }
  }

  private get dpr(): number {
    return this.canvas.width / Math.max(1, this.width);
  }

  private toWorld(ctx: CanvasRenderingContext2D): void {
    const s = this.camera.scale * this.dpr;
    ctx.setTransform(s, 0, 0, s, this.camera.ox * this.dpr, this.camera.oy * this.dpr);
  }

  /** Faktor für Schilder und Zahlen, die herausgezoomt sonst zu klein wären */
  private get enlarge(): number {
    return Math.min(1.35, Math.max(1, SMALL_SCALE / this.camera.scale));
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

  /** Zeichnet Wiese, Strassen und Gebäude neu, wenn sich die Stadt oder der Ausschnitt geändert hat. */
  private drawStill(game: Game): void {
    const { net } = game;
    const { scale, ox, oy } = this.camera;
    const { width, height } = this.canvas;
    const view = [scale, ox, oy, width, height].join();
    if (this.still?.net === net && this.still.version === net.version && this.still.view === view) return;
    this.still = { net, version: net.version, view };

    const ground = this.ground.begin(width, height);
    this.toWorld(ground.ctx);
    const x0 = Math.floor(-ox / scale);
    const y0 = Math.floor(-oy / scale);
    const x1 = Math.ceil((this.width - ox) / scale);
    const y1 = Math.ceil((this.height - oy) / scale);
    drawGrass(ground, x0, y0, x1, y1);
    drawRoads(ground, net);
    drawMarkings(ground, net);

    const roofs = this.roofs.begin(width, height);
    this.toWorld(roofs.ctx);
    const isFree = (x: number, y: number) => {
      const n = nodeAt(x, y);
      return n < 0 || (!net.isStreet(n) && !net.isBuilding(n));
    };
    const around = [-1, 0, 1];
    const plants: Plant[] = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (!isFree(x, y)) continue;
        const open = around.every((dy) => around.every((dx) => isFree(x + dx, y + dy)));
        plants.push(...plantsAt(x, y, open));
      }
    }
    drawPlants(roofs, plants);
    for (const b of game.buildings) (b.kind === 'house' ? drawHouse : drawShop)(roofs, b.color, centerOf(b.node));
  }

  /** Marken am Bildrand für Unfälle und überfüllte Ziele ausserhalb des Bildes. */
  private drawEdgeMarkers(game: Game): void {
    const { pen } = this;
    const view = { w: this.width, h: this.height, insets: this.insets };
    const marker = (m: Point & { angle: number }, color: string) => {
      const tip = { x: m.x + Math.cos(m.angle) * 21, y: m.y + Math.sin(m.angle) * 21 };
      pen.polygon(tip, 3, 9, INK, m.angle);
      pen.box(m.x - 19, m.y - 19, 38, 38, 10, INK);
      pen.box(m.x - 16, m.y - 16, 32, 32, 7, color);
    };
    for (const n of game.accidents.active.keys()) {
      const m = edgeMarker(this.camera, centerOf(n), view);
      if (!m) continue;
      marker(m, PAPER);
      this.burst(m, 13);
    }
    for (const { building, pins, overflow } of game.destinations) {
      const { level, secondsLeft } = waiting(pins, overflow);
      const m = level === 'over' ? edgeMarker(this.camera, centerOf(building.node), view) : null;
      if (!m) continue;
      marker(m, PAINT[building.color]);
      drawPictogram(pen, building.color, { x: m.x, y: m.y - 5 }, 8, LINE, PAINT[building.color]);
      this.tag({ x: m.x, y: m.y + 13 }, `${secondsLeft} s`, 12, SIGNAL.red);
    }
  }

  /** Beschriftung in Bildschirmpixeln, die Transformation muss dazu passen. */
  private tag(p: Point, text: string, size: number, color: string): void {
    const { ctx } = this.pen;
    ctx.font = `800 ${size}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 0.7;
    const h = size * 1.35;
    this.pen.box(p.x - w / 2 - 1.5, p.y - h / 2 - 1.5, w + 3, h + 3, size * 0.35, LINE);
    this.pen.box(p.x - w / 2, p.y - h / 2, w, h, size * 0.25, color);
    ctx.fillStyle = color === SIGNAL.red ? LINE : INK;
    ctx.fillText(text, p.x, p.y + size * 0.05);
  }

  private drawGrid(game: Game): void {
    const { x0, y0, x1, y1 } = cityView(game.net);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) this.pen.dot({ x: x + 0.5, y: y + 0.5 }, 0.06, 'rgba(255,255,255,0.75)');
    }
  }

  private drawOwnRoads(game: Game, tool: 'road' | 'widen'): void {
    this.pen.ctx.lineCap = 'round';
    for (const n of ALL_NODES) {
      for (const d of game.net.streetArms(n)) {
        if (d !== 1 && d !== 2) continue;
        const m = n + DX[d] + DY[d] * GRID_W;
        const own = tool === 'road' ? game.isOwnRoad(n, m) : game.isOwnWide(laneOf(n, d));
        if (own) this.pen.line(centerOf(n), centerOf(m), 'rgba(122,200,255,0.6)', ROAD_W * 0.6);
      }
    }
  }

  private drawSelection(net: Network, sel: Selection): void {
    const { pen } = this;
    pen.ctx.lineCap = 'round';
    if (sel.lane !== null && net.hasLane(sel.lane)) {
      const p = new Path2D();
      for (const l of net.segment(sel.lane)) {
        const [a, d] = [centerOf(laneFrom(l)), laneDir(l)];
        p.moveTo(a.x, a.y);
        p.lineTo(a.x + DX[d], a.y + DY[d]);
      }
      pen.stroke(p, 'rgba(255,255,255,0.3)', net.isWide(sel.lane) ? WIDE_W : ROAD_W);
    }
    if (sel.node !== null) {
      const ring = new Path2D();
      const { x, y } = centerOf(sel.node);
      ring.arc(x, y, 0.62, 0, 2 * Math.PI);
      pen.stroke(ring, LINE, 0.1);
      pen.dot({ x, y }, 0.57, 'rgba(255,255,255,0.18)');
    }
    if (sel.roadPreview) {
      const [a, b] = sel.roadPreview;
      const color = net.canAddStreet(a, b) ? 'rgba(255,255,255,0.75)' : 'rgba(228,65,47,0.65)';
      pen.line(centerOf(a), centerOf(b), color, ROAD_W * 0.8);
    }
  }

  private drawOneWays(net: Network): void {
    for (const n of ALL_NODES) {
      for (const d of net.streetArms(n)) {
        if (net.isOpen(reverse(laneOf(n, d)))) continue;
        const o = centerOf(n);
        this.arrowHead({ x: o.x + DX[d] / 2, y: o.y + DY[d] / 2 }, d, LINE);
      }
    }
  }

  private arrowHead(at: Point, d: Dir, color: string): void {
    const { ctx } = this.pen;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.translate(at.x, at.y);
    ctx.rotate(((d - 1) * Math.PI) / 2);
    this.pen.stroke(new Path2D('M-0.1 -0.14 L0.08 0 L-0.1 0.14'), color, 0.085);
    ctx.restore();
  }

  // --- Regeln ---

  /** Linien liegen unter den Autos, Schilder stehen über Bäumen und Häusern. */
  private drawControls(game: Game, part: 'line' | 'sign'): void {
    for (const n of ALL_NODES) {
      if (game.net.isJunction(n)) this.drawControl(game.net, n, game.controlAt(n), game.time, part);
    }
  }

  private drawControl(net: Network, n: NodeId, c: Control, time: number, part: 'line' | 'sign'): void {
    const { pen } = this;
    const o = centerOf(n);
    pen.ctx.lineCap = 'butt';
    if (c.kind === 'roundabout') {
      if (part === 'sign') return;
      const r = net.hasWideArm(n) ? 0.62 : 0.5;
      pen.dot(o, r + 0.06, KERB);
      pen.dot(o, r, ASPHALT);
      pen.dot(o, 0.18, KERB);
      pen.dot(o, 0.14, GRASS[0]);
      pen.dot({ x: o.x, y: o.y - 0.02 }, 0.09, '#2f8a43');
      return;
    }
    if (c.kind === 'police') {
      if (part === 'sign') return;
      const { a, b } = this.stopLine(net, n, c.arm);
      pen.line(a, b, SIGNAL.green, 0.1);
      this.arrowHead({ x: o.x + DX[c.arm] * 0.16, y: o.y + DY[c.arm] * 0.16 }, opposite(c.arm), SIGNAL.green);
      return;
    }
    if (c.kind === 'rightOfWay' && c.stops.length === 0) {
      if (part === 'line') pen.dot(o, 0.07, '#8b919b');
      return;
    }
    for (const arm of net.streetArms(n)) {
      const { a, b, sign } = this.stopLine(net, n, arm);
      if (c.kind === 'signal') {
        const shows = signalShows(c, time, arm);
        if (part === 'line') pen.line(a, b, SIGNAL[shows], 0.08);
        else this.trafficLight(sign, shows);
      } else if (c.kind === 'priority') {
        const main = c.main.includes(arm);
        if (part === 'sign') this.sign(sign, main ? 'priority' : 'yield');
        else if (!main) this.dashedLine(a, b);
      } else if (c.kind === 'rightOfWay' && c.stops.includes(arm)) {
        if (part === 'line') pen.line(a, b, LINE, 0.08);
        else this.sign(sign, 'stop');
      }
    }
  }

  /** Von nahem eine Ampel mit drei Lichtern, herausgezoomt nur das leuchtende. */
  private trafficLight(p: Point, shows: 'green' | 'yellow' | 'red'): void {
    const { pen } = this;
    if (this.camera.scale < SMALL_SCALE) {
      const r = 0.15 * this.enlarge;
      pen.box(p.x - r, p.y - r, 2 * r, 2 * r, 0.07, INK);
      return pen.dot(p, r * 0.68, SIGNAL[shows]);
    }
    pen.box(p.x - 0.1, p.y - 0.19, 0.2, 0.38, 0.05, INK);
    for (const [i, light] of (['red', 'yellow', 'green'] as const).entries()) {
      pen.dot({ x: p.x, y: p.y + (i - 1) * 0.12 }, 0.05, light === shows ? SIGNAL[light] : '#4a4f57');
    }
  }

  private sign(p: Point, kind: 'priority' | 'yield' | 'stop'): void {
    const { pen } = this;
    const f = this.enlarge;
    const [sides, turn, outer, inner] = {
      priority: [4, 0, LINE, SIGNAL.yellow],
      yield: [3, Math.PI / 2, SIGNAL.red, LINE],
      stop: [8, Math.PI / 8, LINE, SIGNAL.red],
    }[kind] as [number, number, string, string];
    pen.box(p.x - 0.02, p.y, 0.04, 0.22 * f, 0, POLE);
    pen.polygon(p, sides, 0.17 * f, outer, turn);
    pen.polygon(p, sides, (kind === 'stop' ? 0.135 : kind === 'yield' ? 0.09 : 0.12) * f, inner, turn);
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
    this.pen.ctx.save();
    this.pen.ctx.setLineDash([0.05, 0.04]);
    this.pen.line(a, b, LINE, 0.07);
    this.pen.ctx.restore();
  }

  // --- Unfälle, Polizei und Wartende ---

  /** Warnzeichen, Unfälle und Streifen, über den Autos, damit sie im Stau nicht verschwinden. */
  private drawIncidents(game: Game, lag: number): void {
    for (const n of ALL_NODES) {
      if (!game.net.isJunction(n)) continue;
      const o = centerOf(n);
      const accident = game.accidents.at(n);
      if (accident) {
        const [a, b] = [carPose(game.net, accident.cars[0], lag), carPose(game.net, accident.cars[1], lag)];
        const p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.countdown(o, accident.left / ACCIDENT_S);
        this.pen.dot({ x: p.x - 0.14, y: p.y - 0.16 }, 0.17, '#d9dde2');
        this.pen.dot({ x: p.x + 0.12, y: p.y - 0.2 }, 0.2, '#eef0f3');
        this.burst(p, 0.26);
      } else if (game.accidents.isDangerous(n)) {
        this.warningSign({ x: o.x + 0.52, y: o.y - 0.52 }, (0.32 + 0.025 * Math.sin(game.time * 5)) * this.enlarge);
      }
      if (game.police.isAt(n)) this.policeCar({ x: o.x - 0.5, y: o.y + 0.52 }, game.time);
    }
  }

  private countdown(o: Point, share: number): void {
    const { ctx } = this.pen;
    ctx.lineCap = 'round';
    for (const [end, width, color] of [
      [1, 0.14, 'rgba(35,38,43,0.4)'],
      [share, 0.09, '#ff8a1f'],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 0.72, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * end);
      ctx.stroke();
    }
  }

  private burst(p: Point, r: number): void {
    for (const [size, color] of [
      [r, '#ff6a1a'],
      [r * 0.55, MIDDLE],
    ] as const) {
      const star = Array.from({ length: 16 }, (_, i) => {
        const reach = i % 2 === 0 ? size : size * 0.6;
        return [p.x + Math.cos((i * Math.PI) / 8) * reach, p.y + Math.sin((i * Math.PI) / 8) * reach] as const;
      });
      this.pen.shape(star, color);
    }
  }

  private warningSign(p: Point, r: number): void {
    const { pen } = this;
    pen.polygon(p, 3, r * 1.3, LINE, -Math.PI / 2);
    pen.polygon(p, 3, r * 1.08, SIGNAL.red, -Math.PI / 2);
    pen.polygon(p, 3, r * 0.7, LINE, -Math.PI / 2);
    pen.box(p.x - r * 0.07, p.y - r * 0.36, r * 0.14, r * 0.38, r * 0.05, INK);
    pen.dot({ x: p.x, y: p.y + r * 0.18 }, r * 0.09, INK);
  }

  private policeCar(p: Point, time: number): void {
    const { pen } = this;
    pen.box(p.x - 0.27, p.y - 0.13, 0.54, 0.32, 0.09, 'rgba(0,0,0,0.25)');
    pen.box(p.x - 0.27, p.y - 0.16, 0.54, 0.32, 0.09, INK);
    pen.box(p.x - 0.24, p.y - 0.13, 0.48, 0.26, 0.07, LINE);
    pen.box(p.x - 0.24, p.y - 0.04, 0.48, 0.08, 0, PAINT.blue);
    const left = Math.floor(time * 2) % 2 === 0;
    pen.box(p.x - 0.06, p.y - 0.13, 0.12, 0.13, 0.02, left ? '#ff4030' : PAINT_DARK.red);
    pen.box(p.x - 0.06, p.y, 0.12, 0.13, 0.02, left ? PAINT_DARK.blue : '#3fa2ff');
  }

  private drawWaiting({ building, pins, overflow }: Destination, time: number): void {
    const { pen } = this;
    const c = centerOf(building.node);
    const w: Waiting = waiting(pins, overflow);
    if (w.level === 'over') {
      pen.ctx.lineWidth = 0.09 + 0.03 * Math.sin(time * 6);
      pen.ctx.strokeStyle = SIGNAL.red;
      pen.ctx.beginPath();
      pen.ctx.roundRect(c.x - 0.5, c.y - 0.53, 1, 1.06, 0.12);
      pen.ctx.stroke();
    }
    drawWaitBar(pen, c, w);
    if (w.secondsLeft === null) return;
    pen.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Herausgezoomt nur die Zahl, unten am Haus, damit das Zeichen des Ziels sichtbar bleibt.
    const small = this.camera.scale < SMALL_SCALE;
    const at = toScreen(this.camera, c.x, c.y + (small ? 0.4 : 0.12));
    const text = small ? `${w.secondsLeft}` : `${w.secondsLeft} s`;
    this.tag(at, text, Math.max(11, this.camera.scale * 0.3), SIGNAL[w.level === 'over' ? 'red' : 'yellow']);
    this.toWorld(pen.ctx);
  }

  private drawCars(game: Game, lag: number): void {
    const { pen } = this;
    const { ctx } = pen;
    const half = CAR_LEN / 2;
    for (const car of game.traffic.cars) {
      const p = carPose(game.net, car, lag);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      pen.box(-half + 0.02, -0.095, 0.05, 0.19, 0.015, INK);
      pen.box(half - 0.07, -0.095, 0.05, 0.19, 0.015, INK);
      pen.box(-half, -0.08, CAR_LEN, 0.16, 0.05, PAINT[car.color]);
      pen.box(-0.05, -0.06, 0.11, 0.12, 0.03, '#dff1fb');
      pen.box(-0.045, -0.05, 0.06, 0.1, 0.02, PAINT_DARK[car.color]);
      ctx.restore();
    }
  }
}

/** Fertig gezeichnetes Bild in der Grösse des Canvas */
class Layer {
  readonly canvas = document.createElement('canvas');
  private readonly pen = new Pen(this.canvas.getContext('2d')!);

  /** Leert die Ebene. */
  begin(width: number, height: number): Pen {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    } else {
      this.pen.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.pen.ctx.clearRect(0, 0, width, height);
    }
    return this.pen;
  }
}

function drawRoads(pen: Pen, net: Network): void {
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
  pen.ctx.lineCap = 'round';
  pen.ctx.lineJoin = 'round';
  pen.stroke(drives, PATH, DRIVE_W);
  pen.stroke(streets, KERB, ROAD_W + 0.12);
  pen.stroke(wide, KERB, WIDE_W + 0.12);
  pen.stroke(streets, ASPHALT, ROAD_W);
  pen.stroke(wide, ASPHALT, WIDE_W);
}

/** Mittellinien und Spurlinien, an Kreuzungen unterbrochen. */
function drawMarkings(pen: Pen, net: Network): void {
  const narrow = new Path2D();
  const middle = new Path2D();
  const between = new Path2D();
  for (const n of ALL_NODES) {
    const all = net.streetArms(n);
    const broad = all.filter((d) => net.isWide(laneOf(n, d)));
    const c = centerOf(n);
    for (const [arms, path] of [[all.filter((d) => !broad.includes(d)), narrow], [broad, middle]] as const) {
      if (arms.length === 2 && all.length === 2) {
        addStreetTile(path, arms, c);
        continue;
      }
      for (const d of arms) {
        const from = net.isJunction(n) ? 0.48 : 0;
        path.moveTo(c.x + DX[d] * from, c.y + DY[d] * from);
        path.lineTo(c.x + DX[d] * 0.5, c.y + DY[d] * 0.5);
      }
    }
    if (all.length === 2 && all[1] !== opposite(all[0]!)) continue; // Spurlinien enden vor der Kurve
    for (const d of broad) {
      const r = rightOf(d);
      const from = net.isJunction(n) ? 0.48 : 0;
      for (const side of [-TRACK_LINE, TRACK_LINE]) {
        between.moveTo(c.x + DX[d] * from + r.x * side, c.y + DY[d] * from + r.y * side);
        between.lineTo(c.x + DX[d] * 0.5 + r.x * side, c.y + DY[d] * 0.5 + r.y * side);
      }
    }
  }
  const { ctx } = pen;
  ctx.save();
  ctx.lineCap = 'butt';
  pen.stroke(middle, MIDDLE, 0.04);
  ctx.setLineDash([0.14, 0.11]);
  pen.stroke(narrow, 'rgba(255,255,255,0.85)', 0.035);
  ctx.setLineDash([0.14, 0.22]);
  pen.stroke(between, 'rgba(255,255,255,0.75)', 0.025);
  ctx.restore();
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
