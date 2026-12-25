import type { PartPrimitive } from '../../src/framework/types';
import { CLIP_THICKNESS, RACK_HALF } from '../../src/engine/layout';

/** Just wide enough to cover the end of the bar, and clear of the tray below it. */
const CAP_RADIUS = 2.05;

export const rackCaps: PartPrimitive = {
  id: 'car.rack-caps',
  name: 'Brass end-caps',
  category: 'fastener',
  params: {},
  ports: [],
  mechanical: {
    massHint: 'light',
    notes: 'Paired brass end-caps that capture the rack ends while the nose is open.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, 0, -1],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const left = sink.cylinder(CAP_RADIUS, CLIP_THICKNESS, 'z', [0, 0, -RACK_HALF - 2.4]);
    const right = sink.cylinder(CAP_RADIUS, CLIP_THICKNESS, 'z', [0, 0, RACK_HALF + 2.4]);
    return { root: sink.union([left, right]) };
  },
};
