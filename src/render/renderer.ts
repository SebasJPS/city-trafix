import { ACCIDENT_S, GRID_H, GRID_W } from '../sim/config';
import type { Destination, Game } from '../sim/game';
import { signalShows } from '../sim/junctions';
import { DIRS, DX, DY, laneDir, laneFrom, laneOf, type Network, nodeAt, opposite, reverse } from '../sim/network';
import type { Control, Dir, LaneId, NodeId } from '../sim/types';
import { barAt, drawAlarm, drawBuildingShadow, drawHouse, drawPictogram, drawShop, drawWaitBar } from './buildings';
import {
  type Camera,
  cityFrame,
  clampCamera,
  edgeMarker,
  fitCamera,
  type Frame,
  type Insets,
  keepVisible,
  SHALLOW,
  type Tilt,
  tiltFor,
  toScreen,
  zoomAt,
} from './camera';
import { HeatMap, heatPaint, heatTarget } from './heat';
import { Pen } from './pen';
import { carPose, centerOf, LANE_OFFSET, type Point, rightOf } from './pose';
import { drawTree, drawTreeShadow, hidesStreet, treeAt } from './scenery';
import { ASPHALT, FLAME, GRASS, INK, KERB, KERB_SIDE, LEAF, LINE, PAINT, PAPER, PATH, POLE, SIGNAL, SYMBOL } from './theme';
import { drawCar, drawPoliceCar } from './vehicles';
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
const DRIVE_W = 0.34;
/** Breite des Gehsteigs auf beiden Seiten zusammen */
const KERB_W = 0.18;
/** Abstand der Mitte einer Fahrtrichtung auf Hauptstrassen */
const WIDE_LANE_OFFSET = 0.225;
/** Grösster Massstab in Pixeln pro Feld */
const MAX_SCALE = 80;
/** Näher als so beim Ausschnitt der ganzen Stadt gilt als ganz herausgezoomt. */
const FIT_TOLERANCE = 1.01;
const ALL_NODES = Array.from({ length: GRID_W * GRID_H }, (_, n) => n);

export class Renderer {
  camera: Camera = { scale: 1, ox: 0, oy: 0, tilt: SHALLOW };
  private tilt: Tilt = SHALLOW;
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
  private shown: Frame | null = null;
  private readonly heat = new HeatMap();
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
    const tilt = tiltFor(w, h);
    // Ein Ausschnitt gilt nur für seinen Blickwinkel.
    if (tilt !== this.tilt) this.resetView();
    this.tilt = tilt;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  /** Vergisst den Ausschnitt, damit ein neues Spiel nicht langsam heranzoomt. */
  resetView(): void {
    this.shown = null;
    this.chosen = null;
    this.returning = false;
    this.heat.clear();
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
    this.follow(cityFrame(game.net, this.tilt));
    const { ctx } = this.pen;
    this.drawStill(game);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.ground.canvas, 0, 0);
    this.toWorld(this.pen);

    this.drawHeat(game);
    if (sel.tool === 'road') this.drawGrid(game.net);
    if (sel.tool) this.drawOwnRoads(game, sel.tool);
    this.drawSelection(game.net, sel);
    this.drawOneWays(game.net);
    this.drawControls(game, 'line');
    for (const { building, pins, overflow } of game.destinations) {
      if (waiting(pins, overflow).level === 'over') drawAlarm(this.pen, centerOf(building.node), game.time);
    }
    this.drawCars(game, lag);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.roofs.canvas, 0, 0);
    this.toWorld(this.pen);
    this.drawControls(game, 'sign');
    this.drawIncidents(game, lag);
    for (const d of game.destinations) this.drawWaiting(d);
    if (this.chosen) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.drawEdgeMarkers(game);
    }
  }

  private get dpr(): number {
    return this.canvas.width / Math.max(1, this.width);
  }

  private toWorld(pen: Pen): void {
    const { tilt } = this.camera;
    const s = this.camera.scale * this.dpr;
    pen.rise = tilt.rise;
    pen.ctx.setTransform(s * tilt.x, s * tilt.y, -s * tilt.x, s * tilt.y, this.camera.ox * this.dpr, this.camera.oy * this.dpr);
  }

  /** Faktor für Schilder und Zahlen, die herausgezoomt sonst zu klein wären */
  private get enlarge(): number {
    return Math.min(1.35, Math.max(1, SMALL_SCALE / this.camera.scale));
  }

  /** Zoomt sanft mit der wachsenden Stadt hinaus. */
  private follow(target: Frame): void {
    const now = this.shown ?? target;
    const near = (a: number, b: number) => (Math.abs(b - a) < 0.005 ? b : a + (b - a) * 0.04);
    this.shown = {
      x0: near(now.x0, target.x0),
      y0: near(now.y0, target.y0),
      x1: near(now.x1, target.x1),
      y1: near(now.y1, target.y1),
      tilt: target.tilt,
    };
    this.fitted = fitCamera(this.width, this.height, this.shown, this.insets);
    if (this.chosen && this.returning) {
      const { chosen, fitted } = this;
      const step = (a: number, b: number) => a + (b - a) * 0.2;
      this.chosen = {
        scale: step(chosen.scale, fitted.scale),
        ox: step(chosen.ox, fitted.ox),
        oy: step(chosen.oy, fitted.oy),
        tilt: fitted.tilt,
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
    const view = [scale, ox, oy, width, height, this.tilt.x].join();
    if (this.still?.net === net && this.still.version === net.version && this.still.view === view) return;
    this.still = { net, version: net.version, view };

    const ground = this.ground.begin(width, height);
    ground.box(0, 0, width, height, 0, GRASS);
    this.toWorld(ground);
    const roofs = this.roofs.begin(width, height);
    this.toWorld(roofs);
    const trees = this.visibleTiles().flatMap(([x, y]) => {
      const n = nodeAt(x, y);
      const taken = (n >= 0 && (net.isStreet(n) || net.isBuilding(n))) || hidesStreet(net, x, y);
      return (taken ? null : treeAt(x, y)) ?? [];
    });
    const buildings = game.buildings.map((b) => ({ ...b, at: centerOf(b.node) }));
    for (const t of trees) drawTreeShadow(ground, t);
    for (const b of buildings) drawBuildingShadow(ground, b.kind, b.color, b.at);
    drawRoads(ground, net);
    drawMarkings(ground, net);

    // Von hinten nach vorne, damit das Vordere das Hintere verdeckt.
    const standing = [
      ...trees.map((t) => ({ depth: t.x + t.y, draw: () => drawTree(roofs, t) })),
      ...buildings.map(({ kind, color, at }) => ({
        depth: at.x + at.y,
        draw: () => (kind === 'house' ? drawHouse : drawShop)(roofs, color, at),
      })),
    ];
    for (const s of standing.sort((a, b) => a.depth - b.depth)) s.draw();
  }

  /** Alle Felder im Bild, auch ausserhalb des Spielfelds */
  private visibleTiles(): [number, number][] {
    const { scale, ox, oy, tilt } = this.camera;
    const [across, down] = [scale * tilt.x, scale * tilt.y];
    const tiles: [number, number][] = [];
    for (let sum = Math.floor(-oy / down) - 2; sum <= (this.height - oy) / down + 1; sum++) {
      for (let diff = Math.floor(-ox / across) - 1; diff <= (this.width - ox) / across + 1; diff++) {
        if ((sum + diff) % 2 === 0) tiles.push([(sum + diff) / 2, (sum - diff) / 2]);
      }
    }
    return tiles;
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
      drawPictogram(pen, building.color, { x: m.x, y: m.y - 5 }, 8, SYMBOL[building.color], PAINT[building.color]);
      this.tag({ x: m.x, y: m.y + 13 }, `${secondsLeft} s`, 12, SIGNAL.red);
    }
  }

  /** Beschriftung in Bildschirmpixeln, die Transformation muss dazu passen. */
  private tag(p: Point, text: string, size: number, color: string): void {
    const { ctx } = this.pen;
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 0.7;
    const h = size * 1.35;
    this.pen.box(p.x - w / 2 - 1.5, p.y - h / 2 - 1.5, w + 3, h + 3, size * 0.35, LINE);
    this.pen.box(p.x - w / 2, p.y - h / 2, w, h, size * 0.25, color);
    ctx.fillStyle = color === SIGNAL.red ? LINE : INK;
    ctx.fillText(text, p.x, p.y + size * 0.05);
  }

  private drawGrid(net: Network): void {
    for (const n of ALL_NODES) if (!net.isStreet(n) && !net.isBuilding(n)) this.pen.dot(centerOf(n), 0.06, 'rgba(29,36,51,0.32)');
  }

  private drawOwnRoads(game: Game, tool: 'road' | 'widen'): void {
    this.pen.ctx.lineCap = 'round';
    for (const n of ALL_NODES) {
      for (const d of game.net.streetArms(n)) {
        if (d !== 1 && d !== 2) continue;
        const m = n + DX[d] + DY[d] * GRID_W;
        const own = tool === 'road' ? game.isOwnRoad(n, m) : game.isOwnWide(laneOf(n, d));
        if (own) this.pen.line(centerOf(n), centerOf(m), 'rgba(90,170,255,0.65)', ROAD_W * 0.6);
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
      const color = net.canAddStreet(a, b) ? 'rgba(255,255,255,0.75)' : 'rgba(240,66,74,0.7)';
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
      pen.dot(o, 0.19, KERB);
      pen.dot(o, 0.14, LEAF);
      return;
    }
    if (c.kind === 'police') {
      if (part === 'sign') return;
      const { a, b } = this.stopLine(net, n, c.arm);
      pen.line(a, b, SIGNAL.green, 0.1);
      this.arrowHead({ x: o.x + DX[c.arm] * 0.16, y: o.y + DY[c.arm] * 0.16 }, opposite(c.arm), SIGNAL.green);
      return;
    }
    for (const arm of net.streetArms(n)) {
      const { a, b, sign } = this.stopLine(net, n, arm);
      if (c.kind === 'signal') {
        const shows = signalShows(c, time, arm);
        if (part === 'line') pen.line(a, b, SIGNAL[shows], 0.08);
        else pen.upright(sign, () => this.trafficLight(shows));
      } else if (c.kind === 'priority') {
        const main = c.main.includes(arm);
        if (part === 'sign') pen.upright(sign, () => this.sign(main ? 'priority' : 'yield'));
        else if (!main) this.dashedLine(a, b);
      } else if (c.kind === 'rightOfWay' && c.stops.includes(arm)) {
        if (part === 'line') pen.line(a, b, LINE, 0.08);
        else pen.upright(sign, () => this.sign('stop'));
      }
    }
  }

  /** Von nahem eine Ampel mit drei Lichtern, herausgezoomt nur das leuchtende. Steht auf dem Nullpunkt. */
  private trafficLight(shows: 'green' | 'yellow' | 'red'): void {
    const { pen } = this;
    if (this.camera.scale < SMALL_SCALE) {
      const r = 0.15 * this.enlarge;
      pen.box(-r, -r, 2 * r, 2 * r, r * 0.6, INK);
      return pen.dot({ x: 0, y: 0 }, r * 0.68, SIGNAL[shows]);
    }
    pen.box(-0.02, -0.1, 0.04, 0.14, 0, POLE);
    pen.box(-0.11, -0.48, 0.22, 0.42, 0.08, INK);
    for (const [i, light] of (['red', 'yellow', 'green'] as const).entries()) {
      pen.dot({ x: 0, y: -0.395 + i * 0.125 }, 0.052, light === shows ? SIGNAL[light] : '#475067');
    }
  }

  /** Verkehrsschild am Pfosten, der auf dem Nullpunkt steht */
  private sign(kind: 'priority' | 'yield' | 'stop'): void {
    const { pen } = this;
    const f = this.enlarge;
    const [sides, turn, outer, inner] = {
      priority: [4, 0, LINE, SIGNAL.yellow],
      yield: [3, Math.PI / 2, SIGNAL.red, LINE],
      stop: [8, Math.PI / 8, LINE, SIGNAL.red],
    }[kind] as [number, number, string, string];
    const p = { x: 0, y: -0.26 * f };
    pen.box(-0.02, p.y, 0.04, -p.y + 0.02, 0, POLE);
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
        this.pen.upright(p, () => {
          this.pen.dot({ x: -0.14, y: -0.3 }, 0.17, '#cfd6df');
          this.pen.dot({ x: 0.12, y: -0.36 }, 0.2, '#e9edf2');
          this.burst({ x: 0, y: -0.12 }, 0.26);
        });
      } else if (game.accidents.isDangerous(n)) {
        const r = (0.32 + 0.025 * Math.sin(game.time * 5)) * this.enlarge;
        this.pen.upright({ x: o.x - 0.5, y: o.y - 0.5 }, () => this.warningSign({ x: 0, y: -0.1 }, r));
      }
      if (game.police.isAt(n)) drawPoliceCar(this.pen, { x: o.x - 0.5, y: o.y + 0.52 }, game.time);
    }
  }

  private countdown(o: Point, share: number): void {
    const { ctx } = this.pen;
    ctx.lineCap = 'round';
    for (const [end, width, color] of [
      [1, 0.14, 'rgba(29,36,51,0.4)'],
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
      [r * 0.55, FLAME],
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

  private drawWaiting({ building, pins, overflow }: Destination): void {
    const { pen } = this;
    const c = centerOf(building.node);
    const w: Waiting = waiting(pins, overflow);
    if (w.secondsLeft === null) return drawWaitBar(pen, c, w);
    pen.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Anstelle der Leiste. Herausgezoomt nur die Zahl.
    const text = this.camera.scale < SMALL_SCALE ? `${w.secondsLeft}` : `${w.secondsLeft} s`;
    const color = SIGNAL[w.level === 'over' ? 'red' : 'yellow'];
    const at = barAt(c);
    this.tag(toScreen(this.camera, at.x, at.y), text, Math.max(11, this.camera.scale * 0.26), color);
    this.toWorld(pen);
  }

  private drawCars(game: Game, lag: number): void {
    const cars = game.traffic.cars.map((car) => ({ color: car.color, pose: carPose(game.net, car, lag) }));
    cars.sort((a, b) => a.pose.x + a.pose.y - b.pose.x - b.pose.y);
    for (const { color, pose } of cars) drawCar(this.pen, pose, color);
  }

  /** Färbt Spuren, auf denen es stockt. */
  private drawHeat(game: Game): void {
    const { net, traffic } = game;
    const { ctx } = this.pen;
    const paints = new Map<LaneId, string>();
    for (const n of ALL_NODES) {
      for (const d of net.streetArms(n)) {
        const lane = laneOf(n, d);
        const paint = heatPaint(this.heat.next(lane, heatTarget(traffic.carsOnLane(lane))));
        if (paint) paints.set(lane, paint);
      }
    }
    if (paints.size === 0) return;
    ctx.lineCap = 'butt';
    for (const n of ALL_NODES) {
      const arms = net.streetArms(n);
      for (const d of arms) {
        const into = paints.get(reverse(laneOf(n, d)));
        const out = paints.get(laneOf(n, d));
        const bend = arms.length === 2 && arms[1] !== opposite(arms[0]!) ? arms.find((a) => a !== d)! : null;
        if (into) this.heatLine(net, n, d, -1, bend, into);
        if (out && bend === null) this.heatLine(net, n, d, 1, null, out);
      }
    }
  }

  /** Halbe Spur zwischen Rand und Mitte des Felds, in Kurven (`bend`) die ganze bis zum anderen Rand. `way` 1 führt hinaus. */
  private heatLine(net: Network, n: NodeId, d: Dir, way: 1 | -1, bend: Dir | null, paint: string): void {
    const c = centerOf(n);
    const wide = net.isWide(laneOf(n, d));
    const side = wide ? WIDE_LANE_OFFSET : LANE_OFFSET;
    const r = rightOf(way === 1 ? d : opposite(d));
    const at = (t: number): Point => ({ x: c.x + DX[d] * t + r.x * side, y: c.y + DY[d] * t + r.y * side });
    const path = new Path2D();
    const edge = at(0.5);
    path.moveTo(edge.x, edge.y);
    if (bend === null) {
      const end = at(net.isJunction(n) ? net.reach(n, d) + 0.05 : 0);
      path.lineTo(end.x, end.y);
    } else {
      const q = rightOf(bend);
      const s = net.isWide(laneOf(n, bend)) ? WIDE_LANE_OFFSET : LANE_OFFSET;
      path.quadraticCurveTo(
        c.x + r.x * side + q.x * s,
        c.y + r.y * side + q.y * s,
        c.x + DX[bend] * 0.5 + q.x * s,
        c.y + DY[bend] * 0.5 + q.y * s,
      );
    }
    this.pen.stroke(path, paint, wide ? 0.38 : 0.25);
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
  pen.ctx.save();
  pen.ctx.translate(0.035, 0.035);
  pen.stroke(streets, KERB_SIDE, ROAD_W + KERB_W);
  pen.stroke(wide, KERB_SIDE, WIDE_W + KERB_W);
  pen.ctx.restore();
  pen.stroke(streets, KERB, ROAD_W + KERB_W);
  pen.stroke(wide, KERB, WIDE_W + KERB_W);
  pen.stroke(streets, ASPHALT, ROAD_W);
  pen.stroke(wide, ASPHALT, WIDE_W);
}

/** Mittellinie, auf Hauptstrassen durchgezogen und sonst fein gestrichelt, an Kreuzungen unterbrochen. */
function drawMarkings(pen: Pen, net: Network): void {
  const lines = { main: new Path2D(), side: new Path2D() };
  for (const n of ALL_NODES) {
    const all = net.streetArms(n);
    const c = centerOf(n);
    const broad = all.filter((d) => net.isWide(laneOf(n, d)));
    if (all.length === 2 && broad.length !== 1) {
      addStreetTile(broad.length === 2 ? lines.main : lines.side, all, c);
      continue;
    }
    const from = net.isJunction(n) ? 0.48 : 0;
    if (from > 0) {
      for (const d of broad) {
        lines.main.moveTo(c.x + DX[d] * from, c.y + DY[d] * from);
        lines.main.lineTo(c.x + DX[d] * 0.5, c.y + DY[d] * 0.5);
      }
      continue;
    }
    for (const d of all) addStreetTile(broad.includes(d) ? lines.main : lines.side, [d], c);
  }
  pen.ctx.lineCap = 'butt';
  pen.stroke(lines.main, 'rgba(255,255,255,0.8)', 0.04);
  pen.ctx.setLineDash([0.12, 0.13]);
  pen.stroke(lines.side, 'rgba(255,255,255,0.4)', 0.03);
  pen.ctx.setLineDash([]);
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
