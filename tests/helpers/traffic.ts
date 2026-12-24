import { CAR_LEN } from '../../src/sim/config';
import { conflicts, defaultControl } from '../../src/sim/junctions';
import { laneDir, laneOf, laneTo, Network, nodeAt, opposite } from '../../src/sim/network';
import { createRng } from '../../src/sim/rng';
import { driveOut, findRoute } from '../../src/sim/routing';
import { type Car, Traffic } from '../../src/sim/traffic';
import type { Control, Movement, NodeId } from '../../src/sim/types';
import { building, street } from './nets';

/** Wirft, wenn sich zwei Autos auf einer Spur oder Kreuzung in die Quere kommen. */
export function assertNoOverlap(traffic: Traffic): void {
  const byLane = new Map<number, Car[]>();
  const byNode = new Map<NodeId, Car[]>();
  const push = <K>(map: Map<K, Car[]>, key: K, car: Car) =>
    map.set(key, [...(map.get(key) ?? []), car]);
  for (const c of traffic.cars) {
    push(byLane, c.route[c.leg]! * 2 + c.track, c);
    if (c.granted !== null) push(byNode, c.granted, c);
  }
  for (const [lane, cars] of byLane) {
    cars.sort((a, b) => b.pos - a.pos);
    for (let i = 1; i < cars.length; i++) {
      const dist = cars[i - 1]!.pos - cars[i]!.pos;
      if (dist < CAR_LEN) throw new Error(`Spur ${lane}: Abstand ${dist}`);
    }
  }
  for (const [node, cars] of byNode) {
    for (const a of cars) {
      for (const b of cars) {
        if (a !== b && conflicts(a.grantedBy!, movementAt(a, node), movementAt(b, node))) {
          throw new Error(`Kreuzung ${node}: ${a.id} und ${b.id} im Konflikt`);
        }
      }
    }
  }
}

/** Fahrt eines Autos über einen Knoten seiner Route, rund um seine aktuelle Position. */
export function movementAt(car: Car, node: NodeId): Movement {
  const i = laneTo(car.route[car.leg]!) === node ? car.leg : car.leg - 1;
  if (laneTo(car.route[i]!) !== node) throw new Error('Auto ist nicht an diesem Knoten');
  const before = i === car.leg;
  return {
    from: opposite(laneDir(car.route[i]!)),
    to: laneDir(car.route[i + 1]!),
    fromTrack: before ? car.track : car.prevTrack,
    toTrack: before ? car.nextTrack : car.track,
  };
}

export interface Cross {
  net: Network;
  center: NodeId;
  /** Gebäude an den Armen N, O, S, W */
  ends: NodeId[];
  traffic: Traffic;
  setControl(c: Control): void;
}

/** Kreuzung bei (10,10) mit vier Armen zu je 5 Feldern und einem Gebäude an jedem Ende. */
export function cross(initial: Control): Cross {
  const net = new Network();
  street(net, [10, 5], [10, 15]);
  street(net, [5, 10], [15, 10]);
  const ends = [
    building(net, [10, 4], [10, 5]),
    building(net, [16, 10], [15, 10]),
    building(net, [10, 16], [10, 15]),
    building(net, [4, 10], [5, 10]),
  ];
  const center = nodeAt(10, 10);
  let control = initial;
  const traffic = new Traffic(net, (n) => (n === center ? control : defaultControl(net, n)));
  return { net, center, ends, traffic, setControl: (c) => (control = c) };
}

let nextId = 1;
export function spawn(net: Network, traffic: Traffic, home: NodeId, dest: NodeId): boolean {
  const route = findRoute(net, driveOut(net, home), dest)!;
  return traffic.trySpawn({ id: nextId++, color: 'red', home, dest, phase: 'toDest', route });
}

/** Hält alle vier Zuflüsse voll. Bei `straight` fahren alle geradeaus. */
export function feeder(x: Cross, straight = false): () => void {
  const rng = createRng(3);
  return () => {
    x.ends.forEach((home, i) => {
      if (x.traffic.carsOnLane(driveOut(x.net, home)).length > 0) return;
      spawn(x.net, x.traffic, home, x.ends[(i + (straight ? 2 : rng.int(1, 3))) % 4]!);
    });
  };
}

/** Macht alle Strassen eines Netzes zu Hauptstrassen. */
export function widenAll(net: Network): void {
  for (let n = 0; n < 640; n++) for (const d of net.streetArms(n)) net.setWide(laneOf(n, d), true);
}
