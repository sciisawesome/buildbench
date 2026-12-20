import type { PartPrimitive } from '../../src/framework/types';
import { STEER_MODULE, STEER_PINION_TEETH, steerPinionPitchRadius } from '../../src/engine/layout';
import { spurGearPoints } from './gears';
import { tag } from './tag';

export const steeringPinion: PartPrimitive = {
  id: 'car.steering-pinion',
  name: 'Steering pinion knob',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'pinion',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [0, 0, 0],
    },
  ],
  mechanical: {
    rotates: true,
    massHint: 'light',
    notes: 'A vertical pinion. Turning the knob walks the horizontal rack.',
  },
  printSpec: {
    orientation: 'upright',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const pitch = steerPinionPitchRadius();
    const pinion = tag(sink.extrudePolygon(spurGearPoints(STEER_PINION_TEETH, STEER_MODULE), 2.6, 'y'), 'steer-pinion');
    const hub = tag(sink.cylinder(Math.max(1.5, pitch - 1.5), 3.2, 'y'), 'steer-pinion');
    const shaft = tag(sink.cylinder(1.35, 12, 'y', [0, 6.2, 0]), 'steer-pinion');
    const knob = tag(sink.cylinder(6.4, 2.4, 'y', [0, 12.4, 0]), 'steer-pinion');
    const spokeA = tag(sink.box([10.4, 1.3, 1.4], [0, 12.4, 0]), 'steer-pinion');
    const spokeB = tag(sink.box([1.4, 1.3, 10.4], [0, 12.4, 0]), 'steer-pinion');
    return { root: sink.union([pinion, hub, shaft, knob, spokeA, spokeB]) };
  },
};
