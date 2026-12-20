import type { PartPrimitive } from '../../src/framework/types';
import { CAP_FLANGE_RADIUS, CLIP_THICKNESS } from '../../src/engine/layout';

export const retainerClip: PartPrimitive = {
  id: 'car.retainer-clip',
  name: 'Shaft end cap',
  category: 'fastener',
  params: {},
  ports: [],
  mechanical: {
    massHint: 'light',
    notes: 'A press-fit flanged cap that seats flush on a shaft end.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, 0, -1],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const flange = sink.cylinder(CAP_FLANGE_RADIUS, CLIP_THICKNESS, 'z');
    const plug = sink.cylinder(1.7, 2.4, 'z', [0, 0, -0.4]);
    return { root: sink.union([flange, plug]) };
  },
};
