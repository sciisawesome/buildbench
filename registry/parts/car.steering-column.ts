import type { PartPrimitive } from '../../src/framework/types';
import { COLUMN_LENGTH, STEER_MODULE, STEER_PINION_TEETH, steerPinionPitchRadius } from '../../src/engine/layout';
import type { ThreeSink } from '../../src/framework/sink-three';
import { spurGearPoints } from './gears';
import { tag } from './tag';

export const steeringPinion: PartPrimitive = {
  id: 'car.steering-pinion',
  name: 'Steering pinion',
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
    notes: 'A vertical pinion. Turning it walks the horizontal rack.',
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
    const shaft = tag(sink.cylinder(1.45, 4.4, 'y', [0, 2.2, 0]), 'steer-pinion');
    // The column leans back from here, so the bend sits inside a ball joint.
    const joint = tag((sink as ThreeSink).ball(2.35, [0, 4.4, 0]), 'steer-pinion');
    return { root: sink.union([pinion, hub, shaft, joint]) };
  },
};

export const steeringColumn: PartPrimitive = {
  id: 'car.steering-column',
  name: 'Steering column',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'base',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [0, 0, 0],
    },
    {
      id: 'wheel',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [0, COLUMN_LENGTH, 0],
    },
  ],
  mechanical: {
    rotates: true,
    massHint: 'light',
    notes: 'A tilted brass shaft from the pinion up to the cockpit wheel.',
  },
  printSpec: {
    orientation: 'upright',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, _ctx, sink) {
    const shaft = tag(sink.cylinder(1.45, COLUMN_LENGTH, 'y', [0, COLUMN_LENGTH / 2, 0]), 'steer-column');
    const collar = tag(sink.cylinder(2.35, 1.5, 'y', [0, COLUMN_LENGTH - 0.2, 0]), 'steer-column');
    return { root: sink.union([shaft, collar]) };
  },
};
