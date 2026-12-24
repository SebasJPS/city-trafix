import { Loop } from './loop';
import { Renderer, type Selection } from './render/renderer';
import { Game, type Result } from './sim/game';
import { laneFrom, laneTo } from './sim/network';
import { showGameOver, showReward, showStart } from './ui/dialogs';
import { loadHighscore, saveHighscore } from './ui/highscore';
import { Hud } from './ui/hud';
import { attachInput, hitTest } from './ui/input';
import { JunctionPanel } from './ui/junctionPanel';
import { REASON_TEXT, showToast } from './ui/messages';

const canvas = document.querySelector<HTMLCanvasElement>('#city')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

let game = newGame();
let best = loadHighscore();
let speed: 1 | 3 = 1;
let paused = false;
let dialogOpen = false;
/** Platz für das Kreuzungspanel auf schmalen Schirmen. */
const PANEL_SHEET = 460;
const selection: Selection = { node: null, lane: null, roadPreview: null, roadMode: false };

const renderer = new Renderer(canvas);
const loop = new Loop(
  () => game.step(),
  (lag) => renderer.draw(game, selection, lag),
);
const panel = new JunctionPanel(ui, () => {
  selection.node = null;
  layout();
});
const hud = new Hud(ui, { pause: togglePause, speed: setSpeed, roadMode: toggleRoadMode });

function newGame(): Game {
  return new Game(Math.floor(Math.random() * 2 ** 31));
}

function togglePause(): void {
  paused = !paused;
}

function setSpeed(s: 1 | 3): void {
  speed = s;
  paused = false;
}

function toggleRoadMode(): void {
  selection.roadMode = !selection.roadMode;
  selection.lane = null;
  panel.close();
  if (selection.roadMode) {
    showToast(ui, 'Ziehe von einer Strasse aus. Tippe auf ein eigenes Stück, um es zu entfernen.');
  }
}

/** Zeigt den Grund, wenn ein Befehl abgelehnt wurde. */
function report(result: Result): boolean {
  if (!result.ok) showToast(ui, REASON_TEXT[result.reason]);
  return result.ok;
}

attachInput(canvas, {
  camera: () => renderer.camera,
  net: () => game.net,
  roadMode: () => selection.roadMode,
  hover(hit) {
    canvas.style.cursor = hit.kind === 'none' && !selection.roadMode ? 'default' : 'pointer';
    selection.lane = hit.kind === 'street' && !selection.roadMode ? hit.lane : null;
    if (panel.node === null) selection.node = hit.kind === 'junction' && !selection.roadMode ? hit.node : null;
  },
  tap(hit, at) {
    const wasOpen = panel.node;
    panel.close();
    if (hit.kind === 'junction' && hit.node !== wasOpen) {
      panel.open(game, hit.node, at);
      selection.node = hit.node;
      layout();
    } else if (hit.kind === 'street') {
      report(game.cycleOneWay(hit.lane));
    }
  },
  tapRoad(p) {
    const hit = hitTest(game.net, p.x, p.y);
    if (hit.kind === 'street') report(game.removeRoad(laneFrom(hit.lane), laneTo(hit.lane)));
  },
  dragRoad(a, b) {
    if (game.net.isStreet(a) && game.net.streetArms(a).some((d) => laneTo(a * 4 + d) === b)) return true;
    return report(game.addRoad(a, b));
  },
});

window.addEventListener('keydown', (e) => {
  if (dialogOpen || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const onControl = (e.target as Element).closest?.('button, input, [role="button"]');
  if (e.key === ' ' && !onControl) {
    e.preventDefault();
    togglePause();
  } else if (e.key === '1') setSpeed(1);
  else if (e.key === '2') setSpeed(3);
  else if (e.key === 'Escape') {
    if (panel.node !== null) panel.close();
    else if (selection.roadMode) toggleRoadMode();
  }
});

function layout(): void {
  const compact = window.innerHeight <= 480;
  const narrow = window.innerWidth <= 620;
  // Auf schmalen Schirmen liegt das Panel unten, die Stadt rückt dann darüber.
  const below = narrow ? (panel.node === null ? 124 : PANEL_SHEET) : 88;
  renderer.insets = compact ? { top: 48, bottom: 56 } : { top: 72, bottom: below };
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
  if (game.status === 'reward') {
    showReward(ui, game.week, game.offer!, (i) => {
      game.chooseReward(i);
      dialogOpen = false;
    });
    return;
  }
  const { score, week } = game;
  const isRecord = score > best;
  saveHighscore(score);
  best = Math.max(best, score);
  showGameOver(ui, { score, best, isRecord, week }, () => {
    game = newGame();
    renderer.resetView();
    paused = false;
    speed = 1;
    if (selection.roadMode) toggleRoadMode();
    dialogOpen = false;
  });
}

function tick(now: number): void {
  loop.speed = paused || dialogOpen || game.status !== 'running' ? 0 : speed;
  loop.frame(now);
  followStatus();
  hud.update(game, { best, paused, speed, roadMode: selection.roadMode });
  requestAnimationFrame(tick);
}

dialogOpen = true;
showStart(ui, () => (dialogOpen = false));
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
