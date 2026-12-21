import type { PartPrimitive } from '../../src/framework/types';
import { chassisWidth, frontX, rearX } from '../../src/engine/layout';

export const roadsterBody: PartPrimitive = {
  id: 'car.body',
  name: 'Roadster body',
  category: 'structure',
  params: {},
  ports: [
    {
      id: 'cockpit',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [-2, 10, 0],
    },
  ],
  mechanical: {
    massHint: 'medium',
    notes: 'Sculpted birch open-cockpit shell with a tapered nose that leaves the rack exposed.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, ctx, sink) {
    const b = ctx.build;
    const width = chassisWidth(b) + 10;
    const hz = width / 2;
    const noseX = frontX(b) + 8;
    const tailX = rearX(b) - 10;
    const sideL = sink.box([noseX - tailX - 18, 11, 5.2], [(noseX + tailX) / 2 - 2, 8.2, -hz + 2.4]);
    const sideR = sink.box([noseX - tailX - 18, 11, 5.2], [(noseX + tailX) / 2 - 2, 8.2, hz - 2.4]);
    const floor = sink.box([noseX - tailX - 8, 2.4, width - 8], [(noseX + tailX) / 2, 3.4, 0]);
    const nose = sink.box([22, 6.2, width - 16], [noseX - 16, 6.2, 0]);
    const noseTip = sink.box([10, 3.6, width - 24], [noseX - 4, 5.2, 0]);
    const cowl = sink.box([12, 8.4, width - 12], [frontX(b) - 18, 9.4, 0]);
    const tail = sink.box([18, 9.2, width - 10], [tailX + 12, 8.4, 0]);
    const well = sink.box([22, 2.2, 16], [-2, 5.2, 0]);
    const archFL = sink.tube(12.2, 8.6, 5.4, 'z', [frontX(b) - 1, 3.4, -hz + 0.6]);
    const archFR = sink.tube(12.2, 8.6, 5.4, 'z', [frontX(b) - 1, 3.4, hz - 0.6]);
    const archRL = sink.tube(12.2, 8.6, 5.4, 'z', [rearX(b) + 1, 3.4, -hz + 0.6]);
    const archRR = sink.tube(12.2, 8.6, 5.4, 'z', [rearX(b) + 1, 3.4, hz - 0.6]);
    return { root: sink.union([floor, sideL, sideR, nose, noseTip, cowl, tail, well, archFL, archFR, archRL, archRR]) };
  },
};
