import type { PartPrimitive } from '../../src/framework/types';
import {
  AXLE_RADIUS,
  CHASSIS_THICKNESS,
  KINGPIN_RADIUS,
  MOTOR_X,
  axleY,
  chassisAxleLocalY,
  chassisCenterY,
  chassisLength,
  chassisWidth,
  frontX,
  halfKingpin,
  rackBodyY,
  rackRestX,
  rearX,
  steerPinionRest,
} from '../../src/engine/layout';
import type { ThreeSink } from '../../src/framework/sink-three';

export const chassis: PartPrimitive = {
  id: 'car.chassis',
  name: 'Chassis ladder frame',
  category: 'structure',
  params: {},
  ports: [
    {
      id: 'rear-bearing-l',
      kind: 'axle-bearing',
      axis: [0, 0, 1],
      position: (_p, b) => [rearX(b), chassisAxleLocalY(b), -halfKingpin(b)],
      fit: { role: 'hole', diameterParam: 'axleClearance' },
    },
    {
      id: 'rear-bearing-r',
      kind: 'axle-bearing',
      axis: [0, 0, 1],
      position: (_p, b) => [rearX(b), chassisAxleLocalY(b), halfKingpin(b)],
      fit: { role: 'hole', diameterParam: 'axleClearance' },
    },
    {
      id: 'kingpin-l',
      kind: 'kingpin-socket',
      axis: [0, 1, 0],
      position: (_p, b) => [frontX(b), chassisAxleLocalY(b), -halfKingpin(b)],
    },
    {
      id: 'kingpin-r',
      kind: 'kingpin-socket',
      axis: [0, 1, 0],
      position: (_p, b) => [frontX(b), chassisAxleLocalY(b), halfKingpin(b)],
    },
    {
      id: 'steer-mount',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: (_p, b) => {
        const pinion = steerPinionRest(b);
        return [pinion[0], 4, 0];
      },
    },
    {
      id: 'rack-guide',
      kind: 'drive-anchor',
      axis: [0, 0, 1],
      position: (_p, b) => [rackRestX(b), 4, 0],
    },
    {
      id: 'deck',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [0, 4, 0],
    },
  ],
  mechanical: {
    massHint: 'medium',
    notes: 'A stiff ladder frame that holds the axles, drivetrain, and steering in alignment.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
    clearanceParam: 'axleClearance',
  },
  draw(_p, ctx, sink) {
    const b = ctx.build;
    const length = chassisLength(b);
    const width = chassisWidth(b);
    const hx = length / 2;
    const bore = AXLE_RADIUS + Math.max(0.45, ctx.clearance + 0.25);
    const pinBore = KINGPIN_RADIUS + 0.28;
    const pinion = steerPinionRest(b);
    // Wide enough for the axle mounts, and narrow enough for the front tires at full lock.
    const rearHalf = Math.max(width / 2, halfKingpin(b) + bore + 0.6);
    const plate = sink.extrudePlate(
      [
        [-hx, -rearHalf],
        [hx, -rearHalf],
        [hx, rearHalf],
        [-hx, rearHalf],
      ],
      [],
      CHASSIS_THICKNESS,
    );
    (plate as { name: string }).name = 'chassis-deck';
    const sideL = sink.box([length - 4, 6.4, 2], [0, 5.1, 1 - rearHalf]);
    const sideR = sink.box([length - 4, 6.4, 2], [0, 5.1, rearHalf - 1]);
    const mount = motorMount(sink, b);
    const axleLocalY = chassisAxleLocalY(b);
    const cradleL = uCradle(sink, rearX(b), -halfKingpin(b), bore, axleLocalY);
    const cradleR = uCradle(sink, rearX(b), halfKingpin(b), bore, axleLocalY);
    const bossL = boredBoss(sink, frontX(b), -halfKingpin(b), pinBore, axleLocalY - 0.8);
    const bossR = boredBoss(sink, frontX(b), halfKingpin(b), pinBore, axleLocalY - 0.8);
    const postRL = cornerPost(sink, rearX(b), -halfKingpin(b), axleLocalY);
    const postRR = cornerPost(sink, rearX(b), halfKingpin(b), axleLocalY);
    const postFL = cornerPost(sink, frontX(b), -halfKingpin(b), axleLocalY);
    const postFR = cornerPost(sink, frontX(b), halfKingpin(b), axleLocalY);
    const steering = steeringTray(sink as ThreeSink, rackRestX(b), pinion[0], rackBodyY(b) - chassisCenterY(b));
    return {
      root: sink.union([
        plate,
        sideL,
        sideR,
        ...mount,
        postRL,
        postRR,
        postFL,
        postFR,
        ...cradleL,
        ...cradleR,
        ...bossL,
        ...bossR,
        ...steering,
      ]),
    };
  },
};

function motorMount(sink: { box: Function }, b: Parameters<typeof chassisCenterY>[0]) {
  const deckBottom = -CHASSIS_THICKNESS / 2;
  const motorCenter = axleY(b) - chassisCenterY(b);
  const motorTop = motorCenter + 4.6;
  const height = Math.max(2.4, deckBottom - motorTop + 1.4);
  const y = deckBottom - height / 2 + 0.3;
  const saddle = sink.box([12.5, height, 10.2], [MOTOR_X, y, 0]);
  (saddle as { name: string }).name = 'motor-mount';
  const cheekTop = motorTop - 0.4;
  const cheekBottom = motorCenter - 5.4;
  const cheekH = cheekTop - cheekBottom;
  const cheekY = (cheekTop + cheekBottom) / 2;
  const cheekL = sink.box([10.4, cheekH, 1.8], [MOTOR_X + 1.2, cheekY, -5.35]);
  const cheekR = sink.box([10.4, cheekH, 1.8], [MOTOR_X + 1.2, cheekY, 5.35]);
  return [saddle, cheekL, cheekR];
}

function cornerPost(sink: { box: Function }, x: number, z: number, axleLocalY: number) {
  const top = -1.1;
  const bottom = axleLocalY - 1.4;
  const height = Math.max(4, top - bottom);
  return sink.box([2.6, height, 2.6], [x, (top + bottom) / 2, z]);
}

function uCradle(sink: { tube: Function; setRole?: Function }, x: number, z: number, bore: number, y: number) {
  sink.setRole?.('axle');
  const ring = sink.tube(bore + 1.55, bore, 3.4, 'z', [x, y, z]);
  sink.setRole?.('bore');
  const liner = sink.tube(bore + 0.08, bore - 0.12, 3.55, 'z', [x, y, z]);
  sink.setRole?.('structure');
  return [ring, liner];
}

function boredBoss(sink: { tube: Function; setRole?: Function }, x: number, z: number, inner: number, y: number) {
  sink.setRole?.('axle');
  const boss = sink.tube(4.5, inner, 6.2, 'y', [x, y, z]);
  sink.setRole?.('bore');
  const liner = sink.tube(inner + 0.08, Math.max(0.7, inner - 0.22), 6.4, 'y', [x, y, z]);
  sink.setRole?.('structure');
  return [boss, liner];
}

/** One pale plate under the steering gear, with a guide at each side that the rack slides through. */
function steeringTray(sink: ThreeSink, rackX: number, pinionX: number, rackY: number) {
  const deckTop = CHASSIS_THICKNESS / 2;
  const plateTop = deckTop + 0.7;
  sink.setRole('disc');
  const plate = sink.box([7.4, 1.4, 36], [rackX, plateTop - 0.7, 0]);
  const pinionPad = sink.cylinder(6.2, 1.4, 'y', [pinionX, plateTop - 0.7, 0]);
  const guideHeight = rackY + 2 - deckTop;
  const guides = [-8.2, 8.2].map((z) => sink.box([6, guideHeight, 2.4], [rackX, deckTop + guideHeight / 2, z]));
  sink.setRole('axle');
  const seat = sink.cylinder(2.6, rackY - plateTop, 'y', [pinionX, (rackY + plateTop) / 2, 0]);
  sink.setRole('structure');
  return [plate, pinionPad, ...guides, seat];
}
