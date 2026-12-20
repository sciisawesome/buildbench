import type { PartPrimitive } from '../../src/framework/types';
import {
  KINGPIN_HEAD_RADIUS,
  KINGPIN_HEAD_THICKNESS,
  KINGPIN_RADIUS,
  kingpinHeadCenterY,
  knuckleTopY,
} from '../../src/engine/layout';

export const kingpin: PartPrimitive = {
  id: 'car.kingpin',
  name: 'Kingpin',
  category: 'fastener',
  params: {},
  ports: [
    {
      id: 'pin',
      kind: 'kingpin-pin',
      axis: [0, 1, 0],
      position: () => [0, 0, 0],
    },
  ],
  mechanical: {
    massHint: 'light',
    notes: 'A vertical pin. The knuckle turns around it; the chassis stays put.',
  },
  printSpec: {
    orientation: 'upright',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const top = knuckleTopY() + KINGPIN_HEAD_THICKNESS;
    const pinBottom = -6.4;
    const pinHeight = top - pinBottom;
    const pin = sink.cylinder(KINGPIN_RADIUS, pinHeight, 'y', [0, (top + pinBottom) / 2, 0]);
    const head = sink.cylinder(KINGPIN_HEAD_RADIUS, KINGPIN_HEAD_THICKNESS, 'y', [0, kingpinHeadCenterY(), 0]);
    return { root: sink.union([pin, head]) };
  },
};
