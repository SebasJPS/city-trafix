import { Loop } from './loop';
import { toWorld } from './render/camera';
import type { Point } from './render/pose';
import { Renderer, type Selection } from './render/renderer';
import { GOAL_WEEKS } from './sim/config';
import { Game, type Result } from './sim/game';
import { laneFrom, laneTo } from './sim/network';
import type { LaneId, Level } from './sim/types';
import { Boards } from './ui/boards';
import { showBoard, showGameOver, showReward, showStart, showWon } from './ui/dialogs';
import { loadHighscore, saveHighscore, saveOnLeave } from './ui/highscore';
import { Hints } from './ui/hints';
import { Hud, type Tool } from './ui/hud';
import { chooseLang, setLang, t } from './ui/i18n';
import { attachInput, nearestEdge, TOUCH_REACH } from './ui/input';
import { JunctionPanel } from './ui/junctionPanel';
import { loadName, LocalLeaderboard, saveName } from './ui/leaderboard';
import { hideToast, showToast } from './ui/messages';
import { OnlineLeaderboard } from './ui/online';
import { loadStars, saveStars } from './ui/stars';

setLang(chooseLang(location.search, navigator.languages));

const canvas = document.querySelector<HTMLCanvasElement>('#city')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

document.documentElement.lang = t().locale;
canvas.setAttribute('aria-label', t().map);

const KEY_ZOOM = 1.4;

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

let seed = newSeed();
/** Hinter der Stufenwahl ist schon die Stadt zu sehen, in der es dann losgeht. */
let game = new Game(seed);
let hints = new Hints();
/** Leer, wenn es keine gemeinsame Liste gibt, siehe vite.config.ts. */
const boardUrl = import.meta.env.VITE_LEADERBOARD_URL;
const boardsOf = (level: Level) =>
  new Boards(new LocalLeaderboard(level), boardUrl ? new OnlineLeaderboard(level, boardUrl) : null);
const boards: Record<Level, Boards> = { normal: boardsOf('normal'), rushhour: boardsOf('rushhour') };
let best = loadHighscore();
let speed: 1 | 3 = 1;
let paused = false;
let dialogOpen = false;
const selection: Selection = { node: null, lane: null, roadPreview: null, tool: null };

const renderer = new Renderer(canvas);
const loop = new Loop(
  () => game.step(),
  (lag) => renderer.draw(game, selection, lag),
);
const panel = new JunctionPanel(ui, () => (selection.node = null));
const hud = new Hud(ui, {
  pause: togglePause,
  speed: setSpeed,
  tool: toggleTool,
  overview: showAll,
  board: openBoard,
});

/** Beginnt die Partie in der Stadt, die gerade zu sehen ist. */
function begin(level: Level): void {
  game = new Game(seed, level);
  hints = new Hints();
  best = loadHighscore(level);
  dialogOpen = false;
}

/** Baut nach einer Partie eine neue Stadt auf. */
function nextCity(): void {
  seed = newSeed();
  game = new Game(seed, game.level);
  renderer.resetView();
  paused = false;
  speed = 1;
  selection.tool = null;
}

function openBoard(): void {
  if (dialogOpen) return;
  dialogOpen = true;
  panel.close();
  const loaded = { normal: boards.normal.load(), rushhour: boards.rushhour.load() };
  showBoard(ui, loaded, game.level, () => (dialogOpen = false));
}

function togglePause(): void {
  paused = !paused;
}

function setSpeed(s: 1 | 3): void {
  speed = s;
  paused = false;
}

function toggleTool(tool: Tool): void {
  selection.tool = selection.tool === tool ? null : tool;
  selection.lane = null;
  selection.node = null;
  panel.close();
  if (selection.tool) showToast(ui, t().toolHint[tool]);
}

/** Nächster Abschnitt unter einem Punkt auf dem Bildschirm */
function sectionAt(p: Point): LaneId | null {
  const { x, y } = toWorld(renderer.camera, p.x, p.y);
  return nearestEdge(game.net, x, y, Math.max(0.5, TOUCH_REACH / renderer.camera.scale), () => true);
}

function showAll(): void {
  panel.close();
  renderer.showAll();
}

function zoom(factor: number, at?: Point): void {
  panel.close(); // es stünde sonst nicht mehr bei seiner Kreuzung
  renderer.zoom(factor, at);
}

/** Zeigt den Grund, wenn ein Befehl abgelehnt wurde. */
function report(result: Result): boolean {
  if (!result.ok) showToast(ui, t().reason[result.reason]);
  return result.ok;
}

attachInput(canvas, {
  camera: () => renderer.camera,
  net: () => game.net,
  roadMode: () => selection.tool === 'road',
  hover(hit, at) {
    const { tool } = selection;
    if (tool === 'widen') hit = { kind: 'none' };
    canvas.style.cursor = hit.kind === 'none' && !tool ? 'default' : 'pointer';
    selection.lane = hit.kind === 'street' && !tool ? hit.lane : tool === 'widen' && at ? sectionAt(at) : null;
    if (panel.node === null) selection.node = hit.kind === 'junction' && !tool ? hit.node : null;
  },
  tap(hit, at) {
    if (selection.tool === 'widen') {
      const lane = sectionAt(at);
      if (lane !== null) report(game.toggleWide(lane));
      return;
    }
    const wasOpen = panel.node;
    panel.close();
    if (hit.kind === 'junction' && hit.node !== wasOpen) {
      hideToast(ui); // er läge sonst über dem Panel
      panel.open(game, hit.node, at);
      selection.node = hit.node;
    } else if (hit.kind === 'street') {
      report(game.cycleOneWay(hit.lane));
    }
  },
  tapRoad(p, reach) {
    const own = nearestEdge(game.net, p.x, p.y, reach, (a, b) => game.isOwnRoad(a, b));
    const lane = own ?? nearestEdge(game.net, p.x, p.y, reach, () => true);
    if (lane !== null) report(game.removeRoad(laneFrom(lane), laneTo(lane)));
  },
  dragRoad(a, b) {
    if (game.net.isStreet(a) && game.net.streetArms(a).some((d) => laneTo(a * 4 + d) === b)) return true;
    return report(game.addRoad(a, b));
  },
  pan(dx, dy) {
    if (!renderer.zoomed) return;
    panel.close();
    canvas.style.cursor = 'grabbing';
    renderer.pan(dx, dy);
  },
  zoom: (at, factor) => zoom(factor, at),
});

window.addEventListener('keydown', (e) => {
  if (dialogOpen || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const onControl = (e.target as Element).closest?.('button, input, [role="button"]');
  if (e.key === ' ' && !onControl) {
    e.preventDefault();
    togglePause();
  } else if (e.key === '1') setSpeed(1);
  else if (e.key === '2') setSpeed(3);
  else if (e.key === '+' || e.key === '=') zoom(KEY_ZOOM);
  else if (e.key === '-') zoom(1 / KEY_ZOOM);
  else if (e.key === '0') showAll();
  else if (e.key === 'Escape') {
    if (panel.node !== null) panel.close();
    else if (selection.tool) toggleTool(selection.tool);
  }
});

function layout(): void {
  const compact = window.innerHeight <= 480;
  const narrow = window.innerWidth <= 620;
  const below = narrow ? 124 : 88;
  renderer.insets = compact ? { top: 48, bottom: 56 } : { top: 112, bottom: below };
  renderer.resize();
}
window.addEventListener('resize', () => {
  panel.close();
  layout();
});
layout();

/** Öffnet den Dialog, der zum Spielstand gehört. */
function followStatus(): void {
  if (dialogOpen || game.status === 'running') return;
  dialogOpen = true;
  panel.close();
  if (game.status === 'over') finish(false);
  else if (game.week === GOAL_WEEKS) celebrate();
  else offerReward();
}

function offerReward(): void {
  const { week, order, nextOrder } = game;
  showReward(ui, { week, offer: game.offer!, order, nextOrder }, (i) => {
    game.chooseReward(i);
    dialogOpen = false;
  });
}

/** Das Ziel ist erreicht. */
function celebrate(): void {
  saveStars(game.level, game.stars);
  showWon(ui, game, { more: offerReward, stop: () => finish(true) });
}

function chooseLevel(): void {
  showStart(ui, { normal: loadStars('normal'), rushhour: loadStars('rushhour') }, begin);
}

/** `stopped`: nach dem Ziel freiwillig beendet */
function finish(stopped: boolean): void {
  const { score, week, level, stars } = game;
  const isRecord = score > best;
  saveHighscore(score, level);
  best = Math.max(best, score);
  const board = {
    loaded: boards[level].load(),
    name: loadName(),
    enter(name: string) {
      saveName(name);
      return boards[level].enter(name, score, week);
    },
  };
  showGameOver(ui, { score, best, isRecord, week, stars, stopped }, board, {
    again() {
      nextCity();
      begin(level);
    },
    change() {
      nextCity();
      chooseLevel();
    },
  });
}

/** Auf schmalen Schirmen liegt das Panel unten, die gewählte Kreuzung bleibt darüber sichtbar. */
function focusSelection(): void {
  const covers = panel.node !== null && window.innerWidth <= 620;
  renderer.focus = covers
    ? { node: panel.node!, bottom: window.innerHeight - panel.height - 32 }
    : null;
}

function tick(now: number): void {
  focusSelection();
  loop.speed = paused || dialogOpen || game.status !== 'running' ? 0 : speed;
  loop.frame(now);
  followStatus();
  panel.update();
  const hint = dialogOpen ? null : hints.next(game);
  if (hint) showToast(ui, hint);
  hud.update(game, { best, paused, speed, tool: selection.tool, zoomed: renderer.zoomed });
  requestAnimationFrame(tick);
}

saveOnLeave(
  () => game.score,
  () => game.level,
);
dialogOpen = true;
chooseLevel();
requestAnimationFrame(tick);

if (import.meta.env.DEV) {
  Object.assign(window, { trafix: { game: () => game, loop, renderer, selection } });
  // ?stress=200 spult vor, bis so viele Autos fahren, um die Bildrate zu messen.
  const stress = Number(new URLSearchParams(location.search).get('stress'));
  while (stress > 0 && game.traffic.cars.length < stress && game.time < 3600) {
    if (game.status === 'reward') game.chooseReward(0);
    for (const d of game.destinations) d.overflow = 0;
    game.step();
  }
}
