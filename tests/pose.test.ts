import { describe, expect, test } from 'vitest';
import { carPose } from '../src/render/pose';
import { DT } from '../src/sim/config';
import { defaultControl } from '../src/sim/junctions';
import { Network } from '../src/sim/network';
import { Traffic } from '../src/sim/traffic';
import { building, type Pt, street } from './helpers/nets';
import { spawn } from './helpers/traffic';

/** Lässt ein Auto die Strecke abfahren und sammelt seine Lage in jedem Schritt. */
function drive(from: Pt, pts: Pt[], to: Pt) {
  const net = new Network();
  street(net, ...pts);
  const a = building(net, from, pts[0]!);
  const b = building(net, to, pts[pts.length - 1]!);
  const traffic = new Traffic(net, (n) => defaultControl(net, n));
  spawn(net, traffic, a, b);
  const poses = [];
  const car = traffic.cars[0]!;
  for (let t = 0; traffic.cars.length > 0; t += DT) {
    poses.push(carPose(net, car));
    traffic.step(DT, t);
  }
  return poses;
}

describe('Position springt nicht', () => {
  test.each<[string, Pt, Pt[], Pt]>([
    ['Gerade', [1, 5], [[2, 5], [9, 5]], [10, 5]],
    ['Rechtskurve', [1, 5], [[2, 5], [6, 5], [6, 9]], [6, 10]],
    ['Linkskurve', [1, 5], [[2, 5], [6, 5], [6, 2]], [6, 1]],
  ])('%s', (_name, from, pts, to) => {
    const poses = drive(from, pts, to);
    expect(poses.length).toBeGreaterThan(60);
    for (let i = 1; i < poses.length; i++) {
      const [p, q] = [poses[i - 1]!, poses[i]!];
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(0.12);
      const turn = Math.atan2(Math.sin(q.angle - p.angle), Math.cos(q.angle - p.angle));
      expect(Math.abs(turn)).toBeLessThan(0.6);
    }
  });
});

test('Rechtsverkehr: nach Osten unterhalb der Strassenmitte', () => {
  const mid = drive([1, 5], [[2, 5], [9, 5]], [10, 5])[80]!;
  expect(mid.y).toBeCloseTo(5.5 + 0.14, 5);
  expect(mid.angle).toBeCloseTo(0, 5);
  const back = drive([10, 5], [[9, 5], [2, 5]], [1, 5])[80]!;
  expect(back.y).toBeCloseTo(5.5 - 0.14, 5);
});
