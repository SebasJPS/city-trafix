import { Network, nodeAt } from '../../src/sim/network';
import type { NodeId } from '../../src/sim/types';

export type Pt = [number, number];

/** Zieht Strassen entlang rechtwinkliger Eckpunkte. */
export function street(net: Network, ...pts: Pt[]): void {
  for (let i = 1; i < pts.length; i++) {
    let [x, y] = pts[i - 1]!;
    const [tx, ty] = pts[i]!;
    while (x !== tx || y !== ty) {
      const nx = x + Math.sign(tx - x);
      const ny = y + Math.sign(ty - y);
      net.addStreet(nodeAt(x, y), nodeAt(nx, ny));
      x = nx;
      y = ny;
    }
  }
}

/** Ring aus 20 Kanten: Ecken (5,5) und (11,9). */
export function ring(): Network {
  const net = new Network();
  street(net, [5, 5], [11, 5], [11, 9], [5, 9], [5, 5]);
  return net;
}

export function building(net: Network, at: Pt, streetAt: Pt): NodeId {
  net.addDriveway(nodeAt(...at), nodeAt(...streetAt));
  return nodeAt(...at);
}
