import type {
  CheckResult,
  MotionState,
  ParamValues,
  SolvedAssembly,
  Validation,
  Vec3,
} from '../framework/types';
import {
  CHASSIS_THICKNESS,
  WHEEL_WIDTH,
  chassisCenterY,
  chassisHalfWidthAt,
  chassisLength,
  chassisWidth,
  frontX,
  halfKingpin,
  halfTrack,
  wheelInnerGap,
  wheelRadius,
} from './layout';
import { DEG, clamp, rotateAroundY } from './math';
import { solveLinkage } from './motion';

function result(
  id: string,
  level: CheckResult['level'],
  message: string,
  learn: string,
): CheckResult {
  return { id, level, message, learn };
}

export function checkAxleFit(_state: MotionState, b: ParamValues): CheckResult {
  const gap = b.axleClearance ?? 0.3;
  if (gap < 0.2) {
    return result(
      'axle-fit',
      'caution',
      'too tight: axle binds',
      'The bearing hole must be a little larger than the shaft. Below 0.20 mm the axle scrapes and will not spin freely.',
    );
  }
  if (gap > 0.4) {
    return result(
      'axle-fit',
      'caution',
      'too loose: wheels wobble',
      'A large gap lets the shaft rattle in the saddle. The wheel no longer tracks a true circle, so the car wanders.',
    );
  }
  return result(
    'axle-fit',
    'pass',
    `axle fit gap ${gap.toFixed(2)} mm`,
    'A small clearance lets the axle spin without rattling. This lab shows the gap; it does not simulate friction.',
  );
}

export function checkWheelRub(state: MotionState, b: ParamValues): CheckResult {
  const staticGap = wheelInnerGap(b);
  const steeredGap = steeredWheelGap(state, b);
  const gap = Math.min(staticGap, steeredGap);
  if (gap < 1) {
    return result(
      'wheel-rub',
      'caution',
      'wheel rubs the chassis',
      `The inner tyre face is only ${gap.toFixed(1)} mm from the chassis. Rubber needs about 1 mm of air so the wheel can spin without scraping.`,
    );
  }
  return result(
    'wheel-rub',
    'pass',
    `wheel-to-chassis gap ${gap.toFixed(1)} mm`,
    'Track width holds the wheels outboard of the chassis rails so the tyres can roll without rubbing.',
  );
}

function steeredWheelGap(state: MotionState, b: ParamValues): number {
  const fl = state.transforms['wheel-fl'];
  const fr = state.transforms['wheel-fr'];
  if (!fl || !fr) return wheelInnerGap(b);
  const chassisHalf = chassisWidth(b) / 2;
  const leftInner = Math.abs(fl.position[2]) - WHEEL_WIDTH / 2;
  const rightInner = Math.abs(fr.position[2]) - WHEEL_WIDTH / 2;
  return Math.min(leftInner - chassisHalf, rightInner - chassisHalf);
}

function chassisAabb(b: ParamValues): { min: Vec3; max: Vec3 } {
  const y = chassisCenterY(b);
  return {
    min: [-chassisLength(b) / 2, y - CHASSIS_THICKNESS / 2, -chassisWidth(b) / 2],
    max: [chassisLength(b) / 2, y + CHASSIS_THICKNESS / 2 + 1.4, chassisWidth(b) / 2],
  };
}

function pointHitsChassis(p: Vec3, b: ParamValues): boolean {
  const box = chassisAabb(b);
  const half = chassisHalfWidthAt(b, p[0]);
  return (
    p[0] >= box.min[0] &&
    p[0] <= box.max[0] &&
    p[1] >= box.min[1] &&
    p[1] <= box.max[1] &&
    p[2] >= -half &&
    p[2] <= half
  );
}

function wheelSweepHits(b: ParamValues, side: 'l' | 'r', steerDeg: number): boolean {
  const r = wheelRadius(b);
  const rest: Vec3 = [frontX(b), r, side === 'l' ? -halfTrack(b) : halfTrack(b)];
  const king: Vec3 = [frontX(b), r, side === 'l' ? -halfKingpin(b) : halfKingpin(b)];
  const samples = 36;
  for (let i = 0; i < samples; i += 1) {
    const a = (i / samples) * Math.PI * 2;
    for (const face of [-WHEEL_WIDTH / 2, 0, WHEEL_WIDTH / 2]) {
      const local: Vec3 = [Math.cos(a) * (r - 0.4), Math.sin(a) * (r - 0.4), face];
      const unsteered: Vec3 = [rest[0] + local[0], rest[1] + local[1], rest[2] + local[2]];
      const steered = rotateAroundY(unsteered, king, steerDeg * DEG);
      if (pointHitsChassis(steered, b)) return true;
    }
  }
  return false;
}

function steerEnvelopeHits(b: ParamValues, steerDeg: number): boolean {
  const linkage = solveLinkage(b, steerDeg);
  if (linkage.bound) return false;
  return wheelSweepHits(b, 'l', linkage.leftSteerDeg) || wheelSweepHits(b, 'r', linkage.rightSteerDeg);
}

export function findSteerLockAngle(b: ParamValues, upTo: number): number | null {
  const limit = Math.max(0, upTo);
  const steps = 48;
  for (let i = 1; i <= steps; i += 1) {
    const angle = (limit * i) / steps;
    if (steerEnvelopeHits(b, angle) || steerEnvelopeHits(b, -angle)) return angle;
  }
  return null;
}

export function checkSteerLock(_state: MotionState, b: ParamValues): CheckResult {
  const maxSteer = b.maxSteer ?? 30;
  const hit = findSteerLockAngle(b, maxSteer);
  if (hit !== null) {
    return result(
      'steer-lock',
      'blocked',
      `steering binds at ${hit.toFixed(0)}°`,
      'At this lock the swung tyre occupies the same space as the chassis. The wheel cannot yaw further without hitting the plate.',
    );
  }
  return result(
    'steer-lock',
    'pass',
    `steering clear through ${maxSteer.toFixed(0)}°`,
    'The front tyres stay outside the chassis through the current steering lock.',
  );
}

export function checkSteerBind(state: MotionState, b: ParamValues): CheckResult {
  const flagged = state.flags.find((flag) => flag.id === 'steer-bind');
  if (flagged) return flagged;
  const maxSteer = b.maxSteer ?? 30;
  if (solveLinkage(b, maxSteer).bound || solveLinkage(b, -maxSteer).bound) {
    return result(
      'steer-bind',
      'blocked',
      "linkage can't reach this angle",
      'Each steering arm pin travels on a circle. The tie rod is the fixed bar between those pins. If the circles cannot meet, the linkage binds.',
    );
  }
  return result(
    'steer-bind',
    'pass',
    '4-bar linkage reaches this angle',
    'The chassis is the ground link, the two arms swing on the kingpins, and the tie rod closes the loop.',
  );
}

export function checkAckermannScrub(state: MotionState): CheckResult {
  const err = state.readouts.ackermannErrorDeg;
  if (Math.abs(err) > 3) {
    return result(
      'ackermann-scrub',
      'caution',
      'inner tyre scrubs sideways',
      `The inner wheel is ${Math.abs(err).toFixed(1)}° away from the Ackermann ideal. A tyre that is not aimed at the turn centre is dragged sideways and scrubs.`,
    );
  }
  return result(
    'ackermann-scrub',
    'pass',
    `Ackermann error ${err.toFixed(1)}°`,
    'True Ackermann aims both front wheels at the same turn centre, so the tyres roll instead of sliding.',
  );
}

export function checkStability(_state: MotionState, b: ParamValues): CheckResult {
  const track = b.trackWidth ?? 68;
  const base = b.wheelbase ?? 90;
  const ratio = base > 0 ? track / base : 0;
  if (ratio < 0.6) {
    return result(
      'stability',
      'caution',
      'narrow track: tips more easily in turns',
      `Track ÷ wheelbase is ${ratio.toFixed(2)}. A narrow stance puts the centre of mass closer to the outside wheel line, so a turn can tip the car more easily. This is a static stability idea, not a physics sim.`,
    );
  }
  return result(
    'stability',
    'pass',
    `track/wheelbase ${ratio.toFixed(2)}`,
    'A wider track relative to wheelbase gives a broader support polygon, so the car resists tipping in a turn.',
  );
}

export const CAR_VALIDATIONS: readonly Validation[] = [
  { id: 'axle-fit', label: 'Axle fit', run: checkAxleFit },
  { id: 'wheel-rub', label: 'Wheel rub', run: checkWheelRub },
  { id: 'steer-lock', label: 'Steering lock', run: checkSteerLock },
  { id: 'steer-bind', label: 'Steering bind', run: checkSteerBind },
  { id: 'ackermann-scrub', label: 'Ackermann scrub', run: (state) => checkAckermannScrub(state) },
  { id: 'stability', label: 'Stability', run: checkStability },
];

export function runChecks(state: MotionState, b: ParamValues, asm: SolvedAssembly): CheckResult[] {
  return CAR_VALIDATIONS.map((item) => item.run(state, b, asm));
}

export function clampSteer(b: ParamValues, steer: number): number {
  const max = b.maxSteer ?? 30;
  return clamp(steer, -max, max);
}
