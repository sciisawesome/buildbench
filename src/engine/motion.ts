import type {
  AssemblyBuild,
  CheckResult,
  MotionInput,
  MotionState,
  ParamValues,
  Quat,
  SolvedAssembly,
  Vec3,
} from '../framework/types';
import { solveAssembly } from './assembly';
import {
  ARM_LENGTH,
  CHASSIS_DROP,
  RACK_HALF,
  ackermannArmAngle,
  axleY,
  frontX,
  groundClearance,
  halfKingpin,
  halfTrack,
  kingpinTrack,
  rackBodyY,
  rackRestX,
  rackShiftFromSteer,
  rearX,
  steerJointY,
  steerPinionPitchRadius,
  wheelRadius,
} from './layout';
import { wheelSpinRadians } from './drive-heading';
import {
  DEG,
  RAD,
  circleIntersect,
  clamp,
  dist,
  quatFromAxisAngle,
  quatFromYaw,
  quatIdentity,
  quatMul,
  rotateAroundY,
  type Vec2,
} from './math';

export interface LinkageSolution {
  leftSteerDeg: number;
  rightSteerDeg: number;
  leftPin: Vec3;
  rightPin: Vec3;
  leftRackPin: Vec3;
  rightRackPin: Vec3;
  rackShift: number;
  bound: boolean;
}

export { steerJointY } from './layout';

function restArmPin(b: ParamValues, side: 'l' | 'r'): Vec3 {
  const angle = ackermannArmAngle(b);
  const fx = frontX(b);
  const y = steerJointY(b);
  const hk = halfKingpin(b);
  if (side === 'l') {
    return [fx - Math.cos(angle) * ARM_LENGTH, y, -hk + Math.sin(angle) * ARM_LENGTH];
  }
  return [fx - Math.cos(angle) * ARM_LENGTH, y, hk - Math.sin(angle) * ARM_LENGTH];
}

function kingpinPos(b: ParamValues, side: 'l' | 'r'): Vec3 {
  const fx = frontX(b);
  const y = axleY(b);
  const hk = halfKingpin(b);
  return side === 'l' ? [fx, y, -hk] : [fx, y, hk];
}

function restRackPin(b: ParamValues, side: 'l' | 'r'): Vec3 {
  return [rackRestX(b), steerJointY(b), side === 'l' ? -RACK_HALF : RACK_HALF];
}

export function tieLinkLength(b: ParamValues): number {
  return dist(restArmPin(b, 'l'), restRackPin(b, 'l'));
}

function solveSide(b: ParamValues, side: 'l' | 'r', shift: number): { pin: Vec3; steerDeg: number; bound: boolean } {
  const king = kingpinPos(b, side);
  const rest = restArmPin(b, side);
  const rack = restRackPin(b, side);
  const rackPin: Vec3 = [rack[0], rack[1], rack[2] + shift];
  const hits = circleIntersect(
    { x: king[0], z: king[2] },
    ARM_LENGTH,
    { x: rackPin[0], z: rackPin[2] },
    tieLinkLength(b),
  );
  if (!hits) return { pin: rest, steerDeg: 0, bound: Math.abs(shift) > 0.05 };
  const restVec = { x: rest[0] - king[0], z: rest[2] - king[2] };
  const rearward = hits.filter((hit) => hit.x <= king[0] + 0.2);
  const pool = rearward.length ? rearward : hits;
  const pick = Math.hypot(pool[0]!.x - rest[0], pool[0]!.z - rest[2])
    <= Math.hypot((pool[1] ?? pool[0]!).x - rest[0], (pool[1] ?? pool[0]!).z - rest[2])
    ? pool[0]!
    : pool[1]!;
  const pin: Vec3 = [pick.x, steerJointY(b), pick.z];
  const nowVec = { x: pin[0] - king[0], z: pin[2] - king[2] };
  return { pin, steerDeg: signedAngle(restVec, nowVec) * RAD, bound: false };
}

function linkageAtShift(b: ParamValues, shift: number): LinkageSolution {
  const left = solveSide(b, 'l', shift);
  const right = solveSide(b, 'r', shift);
  const leftRack = restRackPin(b, 'l');
  const rightRack = restRackPin(b, 'r');
  return {
    leftSteerDeg: left.steerDeg,
    rightSteerDeg: right.steerDeg,
    leftPin: left.pin,
    rightPin: right.pin,
    leftRackPin: [leftRack[0], leftRack[1], leftRack[2] + shift],
    rightRackPin: [rightRack[0], rightRack[1], rightRack[2] + shift],
    rackShift: shift,
    bound: left.bound || right.bound,
  };
}

export function solveLinkage(b: ParamValues, steerInput: number): LinkageSolution {
  const maxSteer = b.maxSteer ?? 30;
  const delta = clamp(steerInput, -maxSteer, maxSteer);
  if (Math.abs(delta) < 1e-6) return linkageAtShift(b, 0);
  const guess = rackShiftFromSteer(b, delta);
  const probe = linkageAtShift(b, guess);
  if (!probe.bound) return probe;
  return linkageAtShift(b, -guess);
}

function signedAngle(from: Vec2, to: Vec2): number {
  const a = Math.atan2(from.z, from.x);
  const b = Math.atan2(to.z, to.x);
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function idealAckermann(b: ParamValues, steerInput: number): {
  inner: number;
  outer: number;
  radius: number;
} {
  const delta = Math.abs(steerInput);
  if (delta < 1e-6) {
    return { inner: 0, outer: 0, radius: Number.POSITIVE_INFINITY };
  }
  const L = b.wheelbase ?? 90;
  const t = kingpinTrack(b);
  const radius = L / Math.tan(delta * DEG);
  const inner = Math.atan(L / (radius - t / 2)) * RAD;
  const outer = Math.atan(L / (radius + t / 2)) * RAD;
  return { inner, outer, radius };
}

function rollQuat(distance: number, radius: number): Quat {
  return quatFromAxisAngle([0, 0, 1], wheelSpinRadians(distance, radius));
}

function steerQuat(deg: number): Quat {
  return quatFromYaw(deg * DEG);
}

export function solveMotion(
  build: AssemblyBuild,
  params: ParamValues,
  input: MotionInput,
  assembly?: SolvedAssembly,
  installed?: readonly string[],
): MotionState {
  const asm = assembly ?? solveAssembly(build, params);
  const radius = wheelRadius(params);
  const have = installed ? new Set(installed) : null;
  const rackReady = !have || (have.has('steer-pinion') && have.has('rack'));
  const linkageReady = rackReady && (!have || (have.has('link-l') && have.has('link-r')));
  const knuckleReady = linkageReady && (!have || (have.has('knuckle-l') && have.has('knuckle-r')));
  const rackInput = rackReady ? input.steerInput : 0;
  const steerInput = linkageReady ? rackInput : 0;
  const rollDistance = input.rollDistance;
  const wheelRotationDeg = radius > 0 ? (rollDistance / radius) * RAD : 0;
  const linkage = solveLinkage(params, steerInput);
  const rearTravel = rearWheelTravel(params, rollDistance, steerInput);
  const bicycle = (linkage.leftSteerDeg + linkage.rightSteerDeg) / 2;
  const commanded = clamp(steerInput, -(params.maxSteer ?? 30), params.maxSteer ?? 30);
  const ideal = idealAckermann(params, commanded);
  const idealActual = idealAckermann(params, bicycle);
  const turningRight = steerInput > 0.05;
  const turningLeft = steerInput < -0.05;
  const innerSteerDeg = turningRight
    ? Math.abs(linkage.rightSteerDeg)
    : turningLeft
      ? Math.abs(linkage.leftSteerDeg)
      : 0;
  const outerSteerDeg = turningRight
    ? Math.abs(linkage.leftSteerDeg)
    : turningLeft
      ? Math.abs(linkage.rightSteerDeg)
      : 0;
  const ackermannErrorDeg = Math.abs(bicycle) < 0.05 ? 0 : innerSteerDeg - idealActual.inner;
  const rackShiftMm = linkageReady ? linkage.rackShift : rackShiftFromSteer(params, rackInput);
  const steerPinionDeg = rackReady ? (rackShiftMm / Math.max(0.4, steerPinionPitchRadius())) * RAD : 0;
  const drivePinionDeg = 0;

  const transforms: MotionState['transforms'] = {};
  const roll = rollQuat(rollDistance, radius);
  const rollRearL = rollQuat(rearTravel.left, radius);
  const rollRearR = rollQuat(rearTravel.right, radius);
  const leftSteerDeg = knuckleReady ? linkage.leftSteerDeg : 0;
  const rightSteerDeg = knuckleReady ? linkage.rightSteerDeg : 0;
  const leftSteer = steerQuat(leftSteerDeg);
  const rightSteer = steerQuat(rightSteerDeg);

  for (const inst of build.parts) {
    const rest = asm.poses[inst.id];
    if (!rest) continue;
    let rotation = rest.rotation;
    let position = rest.position;

    if (inst.id === 'wheel-rl') {
      rotation = quatMul(rollRearL, rest.rotation);
    } else if (inst.id === 'wheel-rr') {
      rotation = quatMul(rollRearR, rest.rotation);
    } else if (inst.id === 'knuckle-l' || inst.id === 'kingpin-l') {
      rotation = quatMul(leftSteer, rest.rotation);
    } else if (inst.id === 'knuckle-r' || inst.id === 'kingpin-r') {
      rotation = quatMul(rightSteer, rest.rotation);
    } else if (inst.id === 'wheel-fl') {
      const king = kingpinPos(params, 'l');
      position = rotateAroundY(rest.position, king, leftSteerDeg * DEG);
      rotation = quatMul(leftSteer, quatMul(roll, rest.rotation));
    } else if (inst.id === 'wheel-fr') {
      const king = kingpinPos(params, 'r');
      position = rotateAroundY(rest.position, king, rightSteerDeg * DEG);
      rotation = quatMul(rightSteer, quatMul(roll, rest.rotation));
    } else if (inst.id === 'rack' || inst.id === 'caps' || inst.id === 'pins') {
      const lift = inst.id === 'pins' ? 1.4 : 0;
      position = [rackRestX(params), rackBodyY(params) + lift, rackShiftMm];
      rotation = quatIdentity();
    } else if (inst.id === 'steer-pinion') {
      const spin = quatFromAxisAngle([0, 1, 0], (steerPinionDeg * Math.PI) / 180);
      rotation = quatMul(spin, rest.rotation);
    } else if (inst.id === 'column' || inst.id === 'steer-wheel') {
      const spin = quatFromAxisAngle([0, 1, 0], (steerPinionDeg * Math.PI) / 180);
      rotation = quatMul(rest.rotation, spin);
    } else if (inst.id === 'driveshaft') {
      const spin = quatFromAxisAngle([1, 0, 0], wheelSpinRadians(rollDistance, radius));
      rotation = quatMul(spin, rest.rotation);
    } else if (inst.id === 'rotor-rl' || inst.id === 'hub-rl') {
      rotation = quatMul(rollRearL, rest.rotation);
    } else if (inst.id === 'rotor-rr' || inst.id === 'hub-rr') {
      rotation = quatMul(rollRearR, rest.rotation);
    } else if (inst.id === 'rotor-fl' || inst.id === 'hub-fl' || inst.id === 'caliper-fl' || inst.id === 'susp-fl') {
      const king = kingpinPos(params, 'l');
      position = rotateAroundY(rest.position, king, leftSteerDeg * DEG);
      rotation = quatMul(leftSteer, inst.id === 'caliper-fl' || inst.id === 'susp-fl' ? rest.rotation : quatMul(roll, rest.rotation));
    } else if (inst.id === 'rotor-fr' || inst.id === 'hub-fr' || inst.id === 'caliper-fr' || inst.id === 'susp-fr') {
      const king = kingpinPos(params, 'r');
      position = rotateAroundY(rest.position, king, rightSteerDeg * DEG);
      rotation = quatMul(rightSteer, inst.id === 'caliper-fr' || inst.id === 'susp-fr' ? rest.rotation : quatMul(roll, rest.rotation));
    } else if ((inst.id === 'link-l' || inst.id === 'link-r') && linkageReady) {
      const rackPin = inst.id === 'link-l' ? linkage.leftRackPin : linkage.rightRackPin;
      const armPin = inst.id === 'link-l' ? linkage.leftPin : linkage.rightPin;
      position = [
        (rackPin[0] + armPin[0]) / 2,
        (rackPin[1] + armPin[1]) / 2,
        (rackPin[2] + armPin[2]) / 2,
      ];
      const dx = armPin[0] - rackPin[0];
      const dz = armPin[2] - rackPin[2];
      rotation = quatFromAxisAngle([0, 1, 0], Math.atan2(dx, dz));
    }

    transforms[inst.id] = { position, rotation };
  }

  const flags: CheckResult[] = [];
  if (linkage.bound) {
    flags.push({
      id: 'steer-bind',
      level: 'blocked',
      message: "linkage can't reach this angle",
      learn: 'The tie rod is a fixed length. If the two arm circles cannot meet, the 4-bar binds and the wheels cannot take that steer angle.',
    });
  }

  return {
    transforms,
    readouts: {
      wheelRotationDeg,
      rearAxleRotationDeg: 0,
      innerSteerDeg,
      outerSteerDeg,
      turnRadiusMm: ideal.radius,
      groundClearanceMm: groundClearance(params),
      ackermannIdealInnerDeg: ideal.inner,
      ackermannErrorDeg,
      steerPinionDeg,
      drivePinionDeg,
      rackShiftMm,
    },
    flags,
  };
}

function rearWheelTravel(params: ParamValues, travel: number, steerInput: number): { left: number; right: number } {
  if (Math.abs(steerInput) < 0.05) return { left: travel, right: travel };
  const turnR = Math.max(8, (params.wheelbase ?? 90) / Math.tan(Math.abs(steerInput) * DEG));
  const half = halfTrack(params);
  const rightTurn = steerInput > 0;
  const leftPath = rightTurn ? turnR + half : Math.max(2, turnR - half);
  const rightPath = rightTurn ? Math.max(2, turnR - half) : turnR + half;
  return {
    left: travel * (leftPath / turnR),
    right: travel * (rightPath / turnR),
  };
}

export function wheelRotationPer100mm(params: ParamValues): number {
  const r = wheelRadius(params);
  return r > 0 ? (100 / r) * RAD : 0;
}

export { CHASSIS_DROP, rearX, halfTrack, quatIdentity };
