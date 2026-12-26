// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest';
import { SHALLOW, toScreen } from '../src/render/camera';
import { Network, nodeAt } from '../src/sim/network';
import { attachInput } from '../src/ui/input';
import { street } from './helpers/nets';

const net = new Network();
street(net, [2, 5], [10, 5]);
street(net, [6, 5], [6, 9]);

const camera = { scale: 40, ox: 400, oy: 0, tilt: SHALLOW };
/** Mitte eines Felds auf dem Bildschirm */
const tile = (x: number, y: number) => toScreen(camera, x + 0.5, y + 0.5);

let canvas: HTMLCanvasElement;
let roadMode = false;
const on = { tap: vi.fn(), hover: vi.fn(), tapRoad: vi.fn(), dragRoad: vi.fn(() => true), pan: vi.fn(), zoom: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  roadMode = false;
  canvas = document.createElement('canvas');
  canvas.setPointerCapture = () => {};
  attachInput(canvas, {
    ...on,
    camera: () => camera,
    net: () => net,
    roadMode: () => roadMode,
  });
});

function pointer(type: string, id: number, x: number, y: number, more: object = {}): void {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, ...more });
  Object.defineProperties(e, {
    pointerId: { value: id },
    pointerType: { value: 'touch' },
    ...('at' in more ? { timeStamp: { value: more.at } } : {}),
  });
  canvas.dispatchEvent(e);
}

const panned = () =>
  (on.pan.mock.calls as unknown as [number, number][]).reduce((s, [x, y]) => [s[0]! + x, s[1]! + y], [0, 0]);

test('Ziehen verschiebt die Karte, ohne zu tippen', () => {
  pointer('pointerdown', 1, 100, 100);
  pointer('pointermove', 1, 130, 110);
  pointer('pointermove', 1, 160, 130);
  pointer('pointerup', 1, 160, 130);
  expect(panned()).toEqual([60, 30]);
  expect(on.tap).not.toHaveBeenCalled();
});

test('kleines Zittern bleibt ein Tipp', () => {
  const { x, y } = tile(6, 5);
  pointer('pointerdown', 1, x, y);
  pointer('pointermove', 1, x + 3, y + 2);
  pointer('pointerup', 1, x + 3, y + 2);
  expect(on.pan).not.toHaveBeenCalled();
  expect(on.tap).toHaveBeenCalledWith({ kind: 'junction', node: nodeAt(6, 5) }, { x: x + 3, y: y + 2 });
});

test('zwei Finger zoomen um ihre Mitte und verschieben, danach kein Tipp', () => {
  pointer('pointerdown', 1, 100, 100);
  pointer('pointerdown', 2, 200, 100);
  pointer('pointermove', 2, 300, 100);
  expect(on.zoom).toHaveBeenCalledWith({ x: 200, y: 100 }, 2);
  expect(panned()).toEqual([50, 0]);
  pointer('pointerup', 2, 300, 100);
  pointer('pointermove', 1, 150, 150);
  pointer('pointerup', 1, 150, 150);
  expect(panned()).toEqual([50, 0]);
  expect(on.tap).not.toHaveBeenCalled();
});

test('Mausrad zoomt am Zeiger', () => {
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 50, clientY: 60, cancelable: true }));
  const [at, factor] = on.zoom.mock.calls[0] as unknown as [object, number];
  expect(at).toEqual({ x: 50, y: 60 });
  expect(factor).toBeGreaterThan(1);
});

test('im Strassenmodus baut ein Finger, auch bei einem schnellen Wisch', () => {
  roadMode = true;
  const [from, to] = [tile(10, 5), tile(11, 5)];
  pointer('pointerdown', 1, from.x, from.y, { at: 0 });
  pointer('pointermove', 1, to.x, to.y, { at: 40 });
  expect(on.dragRoad).not.toHaveBeenCalled(); // es könnte noch ein zweiter Finger kommen
  pointer('pointerup', 1, to.x, to.y, { at: 60 });
  expect(on.dragRoad).toHaveBeenCalledWith(nodeAt(10, 5), nodeAt(11, 5));
  expect(on.pan).not.toHaveBeenCalled();
});

test('im Strassenmodus bauen zwei Finger nichts', () => {
  roadMode = true;
  const [from, to, side] = [tile(10, 5), tile(11, 5), tile(10, 4)];
  pointer('pointerdown', 1, from.x, from.y, { at: 0 });
  pointer('pointermove', 1, to.x, to.y, { at: 40 });
  pointer('pointerdown', 2, to.x + 40, to.y + 80, { at: 60 });
  pointer('pointermove', 1, side.x, side.y, { at: 300 });
  pointer('pointerup', 2, to.x + 40, to.y + 80, { at: 310 });
  pointer('pointerup', 1, side.x, side.y, { at: 320 });
  expect(on.dragRoad).not.toHaveBeenCalled();
  expect(on.tapRoad).not.toHaveBeenCalled();
  expect(on.zoom).toHaveBeenCalled();
});
