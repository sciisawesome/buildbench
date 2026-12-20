import type { PartPrimitive } from '../../src/framework/types';
import {
  ARM_LENGTH,
  ARM_THICKNESS,
  KINGPIN_RADIUS,
  KNUCKLE_BOSS_HEIGHT,
  SHOULDER_RADIUS,
  SHOULDER_THICKNESS,
  STUB_RADIUS,
  STEER_COLLAR_HEIGHT,
  STEER_COLLAR_RADIUS,
  STEER_PIN_HEIGHT,
  STEER_PIN_RADIUS,
  WHEEL_WIDTH,
  ackermannArmAngle,
  clipCenterOffset,
  stubLength,
} from '../../src/engine/layout';

function rotatedRect(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angle: number,
): Array<readonly [number, number]> {
  const hw = w / 2;
  const hh = h / 2;
  const corners: Array<readonly [number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return corners.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c] as const);
}

export const steeringKnuckle: PartPrimitive = {
  id: 'car.steering-knuckle',
  name: 'Steering knuckle',
  category: 'steering',
  params: {},
  ports: [
    {
      id: 'kingpin',
      kind: 'kingpin-socket',
      axis: [0, 1, 0],
      position: () => [0, 0, 0],
    },
    {
      id: 'stub',
      kind: 'axle-wheel-seat',
      axis: [0, 0, 1],
      position: (_p, b) => [0, 0, -stubLength(b)],
    },
    {
      id: 'arm-pin',
      kind: 'steer-arm-pin',
      axis: [0, 1, 0],
      position: (_p, b) => {
        const angle = ackermannArmAngle(b);
        return [-Math.cos(angle) * ARM_LENGTH, 3.6, Math.sin(angle) * ARM_LENGTH];
      },
    },
  ],
  mechanical: {
    rotates: true,
    massHint: 'light',
    notes: 'The knuckle pivots on a vertical kingpin so the front wheel can steer.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, ctx, sink) {
    const stub = stubLength(ctx.build);
    const angle = ackermannArmAngle(ctx.build);
    const pinX = -Math.cos(angle) * ARM_LENGTH;
    const pinZ = Math.sin(angle) * ARM_LENGTH;
    const boss = sink.tube(4.3, KINGPIN_RADIUS + 0.28, KNUCKLE_BOSS_HEIGHT, 'y');
    const knuckleSink = sink as { setRole?: (role: string) => void };
    knuckleSink.setRole?.('bore');
    const knuckleLiner = sink.tube(KINGPIN_RADIUS + 0.34, KINGPIN_RADIUS + 0.16, KNUCKLE_BOSS_HEIGHT + 0.2, 'y');
    knuckleSink.setRole?.('metal');
    const shoulderZ = -stub + WHEEL_WIDTH / 2 + SHOULDER_THICKNESS / 2;
    const stubEnd = -stub - clipCenterOffset() - 1.1;
    const stubLen = Math.abs(stubEnd) + 1.2;
    const axle = sink.cylinder(STUB_RADIUS, stubLen, 'z', [0, 0, stubEnd / 2 + 0.4]);
    const shoulder = sink.cylinder(SHOULDER_RADIUS, SHOULDER_THICKNESS, 'z', [0, 0, shoulderZ]);
    const armCx = pinX / 2;
    const armCz = pinZ / 2;
    const armAngle = Math.atan2(armCz, armCx);
    const arm = sink.extrudePolygon(rotatedRect(armCx, armCz, ARM_LENGTH, 2.6, armAngle), ARM_THICKNESS, 'y');
    const collar = sink.cylinder(STEER_COLLAR_RADIUS, STEER_COLLAR_HEIGHT, 'y', [
      pinX,
      ARM_THICKNESS / 2 + STEER_COLLAR_HEIGHT / 2,
      pinZ,
    ]);
    const pin = sink.cylinder(STEER_PIN_RADIUS, STEER_PIN_HEIGHT, 'y', [pinX, STEER_PIN_HEIGHT / 2 - 0.4, pinZ]);
    return { root: sink.union([boss, knuckleLiner, axle, shoulder, arm, collar, pin]) };
  },
};
