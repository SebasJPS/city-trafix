import { Loop } from './loop';
import { Renderer, type Selection } from './render/renderer';
import { Game } from './sim/game';

const canvas = document.querySelector<HTMLCanvasElement>('#city')!;
const renderer = new Renderer(canvas);
const game = new Game(Date.now());
const selection: Selection = { node: null, lane: null, roadPreview: null, roadMode: false };
const loop = new Loop(
  () => {
    if (game.status === 'reward') game.chooseReward(0);
    game.step();
  },
  (lag) => renderer.draw(game, selection, lag),
);

window.addEventListener('resize', () => renderer.resize());
const tick = (now: number) => {
  loop.frame(now);
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

if (import.meta.env.DEV) Object.assign(window, { trafix: { game, loop, renderer } });
