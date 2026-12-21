import type { PartPrimitive } from '../../src/framework/types';
import { RACK_HALF } from '../../src/engine/layout';

export const retainerPins: PartPrimitive = {
  id: 'car.retainer-pins',
  name: 'Retaining pins',
  category: 'fastener',
  params: {},
  ports: [],
  mechanical: {
    massHint: 'light',
    notes: 'Inner brass retaining pins seated while the front nose is open.',
  },
  printSpec: {
    orientation: 'upright',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const left = sink.cylinder(1.15, 6.4, 'y', [0, 1.2, -RACK_HALF + 2.2]);
    const right = sink.cylinder(1.15, 6.4, 'y', [0, 1.2, RACK_HALF - 2.2]);
    return { root: sink.union([left, right]) };
  },
};
