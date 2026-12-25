import type { PartPrimitive } from '../../src/framework/types';

export const cockpitWheel: PartPrimitive = {
  id: 'car.steer-wheel',
  name: 'Cockpit wheel',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'hub',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [0, 0, 0],
    },
  ],
  mechanical: {
    rotates: true,
    massHint: 'light',
    notes: 'A tilted brass cockpit wheel that turns with steering input.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const rim = sink.tube(7.4, 5.8, 1.5, 'y');
    const spokeA = sink.box([12.4, 1.1, 1.3], [0, 0, 0]);
    const spokeB = sink.box([1.3, 1.1, 12.4], [0, 0, 0]);
    const hub = sink.cylinder(2.2, 2.2, 'y');
    const root = sink.union([rim, spokeA, spokeB, hub]);
    (root as { name?: string }).name = 'cockpit-wheel';
    // Its thin shadow falls on the hood and deck as a smudge.
    for (const part of [rim, spokeA, spokeB, hub]) (part as { castShadow: boolean }).castShadow = false;
    return { root };
  },
};
