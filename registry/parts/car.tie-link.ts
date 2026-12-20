import type { PartPrimitive } from '../../src/framework/types';
import {
  CLEVIS_HEIGHT,
  CLEVIS_INNER,
  CLEVIS_OUTER,
  TIE_ROD_THICKNESS,
} from '../../src/engine/layout';
import { tieLinkLength } from '../../src/engine/motion';

export const tieLink: PartPrimitive = {
  id: 'car.tie-link',
  name: 'Tie-rod link',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'inner',
      kind: 'steer-arm-pin',
      axis: [0, 1, 0],
      position: (_p, b) => [0, 0, -tieLinkLength(b) / 2],
    },
    {
      id: 'outer',
      kind: 'tie-rod-end',
      axis: [0, 1, 0],
      position: (_p, b) => [0, 0, tieLinkLength(b) / 2],
    },
  ],
  mechanical: {
    massHint: 'light',
    notes: 'A short link with a pin joint at both ends.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, ctx, sink) {
    const length = tieLinkLength(ctx.build);
    const bar = sink.box([TIE_ROD_THICKNESS, 2.2, Math.max(4, length - 3.2)]);
    const eyeL = sink.tube(CLEVIS_OUTER, CLEVIS_INNER, CLEVIS_HEIGHT, 'y', [0, 0, -length / 2]);
    const eyeR = sink.tube(CLEVIS_OUTER, CLEVIS_INNER, CLEVIS_HEIGHT, 'y', [0, 0, length / 2]);
    const linkSink = sink as { setRole?: (role: string) => void };
    linkSink.setRole?.('bore');
    const linerL = sink.tube(CLEVIS_INNER + 0.06, Math.max(0.7, CLEVIS_INNER - 0.18), CLEVIS_HEIGHT + 0.15, 'y', [0, 0, -length / 2]);
    const linerR = sink.tube(CLEVIS_INNER + 0.06, Math.max(0.7, CLEVIS_INNER - 0.18), CLEVIS_HEIGHT + 0.15, 'y', [0, 0, length / 2]);
    linkSink.setRole?.('metal');
    return { root: sink.union([bar, eyeL, eyeR, linerL, linerR]) };
  },
};
