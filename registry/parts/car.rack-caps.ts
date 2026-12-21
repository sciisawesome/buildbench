import type { PartPrimitive } from '../../src/framework/types';
import { CAP_FLANGE_RADIUS, CLIP_THICKNESS, RACK_HALF } from '../../src/engine/layout';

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
    const left = sink.cylinder(CAP_FLANGE_RADIUS, CLIP_THICKNESS, 'z', [0, 0, -RACK_HALF - 1.6]);
    const right = sink.cylinder(CAP_FLANGE_RADIUS, CLIP_THICKNESS, 'z', [0, 0, RACK_HALF + 1.6]);
    return { root: sink.union([left, right]) };
  },
};
