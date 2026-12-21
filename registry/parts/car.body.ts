import type { PartPrimitive } from '../../src/framework/types';
import { chassisWidth, frontX, rackRestX, rearX } from '../../src/engine/layout';
import type { ThreeSink } from '../../src/framework/sink-three';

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
    const fx = frontX(b);
    const tailX = rearX(b) - 10;
    const bay = rackRestX(b) - 2;
    const hoodSink = sink as ThreeSink;
    const floor = sink.box([bay - tailX - 4, 2.2, width - 10], [(bay + tailX) / 2 - 2, 3.2, 0]);
    const sideL = sink.box([bay - tailX - 8, 8.4, 4.6], [(bay + tailX) / 2 - 6, 7.4, -hz + 2.2]);
    const sideR = sink.box([bay - tailX - 8, 8.4, 4.6], [(bay + tailX) / 2 - 6, 7.4, hz - 2.2]);
    const well = sink.box([20, 1.8, 15], [-3, 4.8, 0]);
    const tail = hoodSink.extrudeBeveled(
      [
        [tailX, 3.4],
        [tailX + 2, 8.8],
        [tailX + 10, 10.4],
        [tailX + 18, 8.2],
        [tailX + 20, 4.2],
        [tailX + 8, 3.2],
      ],
      width - 12,
    );
    const hood = hoodSink.extrudeBeveled(
      [
        [bay - 16, 6.6],
        [bay - 14, 12.2],
        [bay - 6, 11.4],
        [bay, 8.6],
        [bay + 1, 6.4],
        [bay - 8, 5.8],
        [bay - 14, 5.8],
      ],
      width - 16,
    );
    const railL = hoodSink.extrudeBeveled(
      [
        [bay - 2, 5.2],
        [fx + 2, 5.6],
        [fx + 8, 4.8],
        [fx + 6, 3.8],
        [bay, 4.2],
      ],
      4.2,
    );
    const railR = hoodSink.extrudeBeveled(
      [
        [bay - 2, 5.2],
        [fx + 2, 5.6],
        [fx + 8, 4.8],
        [fx + 6, 3.8],
        [bay, 4.2],
      ],
      4.2,
    );
    const railLObj = railL as { position?: { z: number } };
    const railRObj = railR as { position?: { z: number } };
    if (railLObj.position) railLObj.position.z = -hz + 3.2;
    if (railRObj.position) railRObj.position.z = hz - 3.2;
    const cowl = hoodSink.extrudeBeveled(
      [
        [bay - 8, 7.4],
        [bay - 6, 12.6],
        [bay, 12.4],
        [bay + 1, 8.2],
        [bay - 4, 6.8],
      ],
      width - 14,
    );
    const archFL = sink.tube(12.2, 8.6, 5.2, 'z', [fx - 1, 3.2, -hz + 0.6]);
    const archFR = sink.tube(12.2, 8.6, 5.2, 'z', [fx - 1, 3.2, hz - 0.6]);
    const archRL = sink.tube(12.2, 8.6, 5.2, 'z', [rearX(b) + 1, 3.2, -hz + 0.6]);
    const archRR = sink.tube(12.2, 8.6, 5.2, 'z', [rearX(b) + 1, 3.2, hz - 0.6]);
    return { root: sink.union([floor, sideL, sideR, well, tail, hood, railL, railR, cowl, archFL, archFR, archRL, archRR]) };
  },
};
