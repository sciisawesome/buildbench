import type { PartPrimitive } from '../../src/framework/types';

export const seatBolster: PartPrimitive = {
  id: 'car.seat',
  name: 'Seat bolster',
  category: 'structure',
  params: {},
  ports: [],
  mechanical: {
    massHint: 'light',
    notes: 'A birch cockpit seat bolted flush to the chassis floor.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const pad = sink.box([12, 2.4, 14], [0, 0, 0]);
    (pad as { name: string }).name = 'seat-base';
    const back = sink.box([2.2, 7.2, 13], [-5.4, 3.4, 0]);
    return { root: sink.union([pad, back]) };
  },
};
