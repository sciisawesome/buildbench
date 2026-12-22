import type { PartPrimitive } from '../../src/framework/types';
import {
  AXLE_RADIUS,
  SHOULDER_RADIUS,
  SHOULDER_THICKNESS,
  WHEEL_WIDTH,
  axleLength,
  halfKingpin,
  halfTrack,
} from '../../src/engine/layout';

export const rearAxle: PartPrimitive = {
  id: 'car.rear-axle',
  name: 'Rear axle',
  category: 'axle',
  params: {},
  ports: [
    {
      id: 'journal-l',
      kind: 'axle-journal',
      axis: [0, 0, 1],
      position: (_p, b) => [0, 0, -halfKingpin(b)],
      fit: { role: 'shaft', diameterParam: 'axleClearance' },
    },
    {
      id: 'journal-r',
      kind: 'axle-journal',
      axis: [0, 0, 1],
      position: (_p, b) => [0, 0, halfKingpin(b)],
      fit: { role: 'shaft', diameterParam: 'axleClearance' },
    },
    {
      id: 'seat-l',
      kind: 'axle-wheel-seat',
      axis: [0, 0, 1],
      position: (_p, b) => [0, 0, -halfTrack(b)],
    },
    {
      id: 'seat-r',
      kind: 'axle-wheel-seat',
      axis: [0, 0, 1],
      position: (_p, b) => [0, 0, halfTrack(b)],
    },
  ],
  mechanical: {
    rotates: false,
    massHint: 'light',
    notes: 'A rear axle with a differential gear that turns driveshaft spin into wheel rotation.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
    clearanceParam: 'axleClearance',
  },
  draw(_p, ctx, sink) {
    const length = axleLength(ctx.build);
    const ht = halfTrack(ctx.build);
    const shaft = sink.cylinder(AXLE_RADIUS, length, 'z');
    const gear = sink.cylinder(6.4, 2.2, 'y', [0, 0, 0]);
    (gear as { name: string }).name = 'diff-gear';
    const shoulderL = sink.cylinder(SHOULDER_RADIUS, SHOULDER_THICKNESS, 'z', [
      0,
      0,
      -ht + WHEEL_WIDTH / 2 + SHOULDER_THICKNESS / 2,
    ]);
    const shoulderR = sink.cylinder(SHOULDER_RADIUS, SHOULDER_THICKNESS, 'z', [
      0,
      0,
      ht - WHEEL_WIDTH / 2 - SHOULDER_THICKNESS / 2,
    ]);
    return { root: sink.union([shaft, gear, shoulderL, shoulderR]) };
  },
};
