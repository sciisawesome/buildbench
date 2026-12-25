import type { PartPrimitive } from '../../src/framework/types';
import {
  CLEVIS_HEIGHT,
  RACK_HALF,
  RACK_TOOTH_DEPTH,
  STEER_MODULE,
  STEER_PIN_HEIGHT,
  STEER_PIN_RADIUS,
  TIE_ROD_THICKNESS,
  rackBodyY,
  steerJointY,
} from '../../src/engine/layout';
import { rackOutline } from './gears';

export const steeringRack: PartPrimitive = {
  id: 'car.rack',
  name: 'Steering rack',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'guide',
      kind: 'drive-anchor',
      axis: [0, 0, 1],
      position: () => [0, 0, 0],
    },
    {
      id: 'end-l',
      kind: 'tie-rod-end',
      axis: [0, 1, 0],
      position: (_p, b) => [0, steerJointY(b) - rackBodyY(b), -RACK_HALF],
    },
    {
      id: 'end-r',
      kind: 'tie-rod-end',
      axis: [0, 1, 0],
      position: (_p, b) => [0, steerJointY(b) - rackBodyY(b), RACK_HALF],
    },
  ],
  mechanical: {
    massHint: 'light',
    notes: 'A toothed bar that slides straight left and right inside the chassis guide.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, ctx, sink) {
    const length = RACK_HALF * 2 + 4;
    const pinY = steerJointY(ctx.build) - rackBodyY(ctx.build);
    const bar = sink.extrudePolygon(
      rackOutline(length, TIE_ROD_THICKNESS / 2, STEER_MODULE, RACK_TOOTH_DEPTH),
      2.4,
      'y',
    );
    // Each pin runs from the bar down through the deck to the tie rod.
    const pinBottom = pinY - STEER_PIN_HEIGHT / 2;
    const pinL = sink.cylinder(STEER_PIN_RADIUS, -pinBottom, 'y', [0, pinBottom / 2, -RACK_HALF]);
    const pinR = sink.cylinder(STEER_PIN_RADIUS, -pinBottom, 'y', [0, pinBottom / 2, RACK_HALF]);
    const bossL = sink.cylinder(2.1, CLEVIS_HEIGHT, 'y', [0, pinY - 0.4, -RACK_HALF]);
    const bossR = sink.cylinder(2.1, CLEVIS_HEIGHT, 'y', [0, pinY - 0.4, RACK_HALF]);
    return { root: sink.union([bar, pinL, pinR, bossL, bossR]) };
  },
};
