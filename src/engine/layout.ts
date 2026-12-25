import type { ParamValues, Vec3 } from '../framework/types';

export const AXLE_DIAMETER = 4;
export const AXLE_RADIUS = 2;
export const WHEEL_WIDTH = 8;
export const HUB_DIAMETER = 8;
export const HUB_RADIUS = 4;
export const SPOKE_COUNT = 5;
export const CHASSIS_THICKNESS = 4;
export const CHASSIS_DROP = 6;
export const ARM_LENGTH = 12;
export const ARM_THICKNESS = 2.4;
export const KINGPIN_DIAMETER = 3;
export const KINGPIN_RADIUS = 1.5;
export const TIE_ROD_THICKNESS = 3.2;
export const CLIP_THICKNESS = 2.2;
export const CAP_FLANGE_RADIUS = 3.5;
export const RACK_HALF = 11;
export const RACK_MAX_SHIFT = 2.8;
export const STUB_RADIUS = 2;
export const STEER_PIN_RADIUS = 1.25;
export const STEER_PIN_HEIGHT = 5.6;
export const STEER_COLLAR_RADIUS = 2.2;
export const STEER_COLLAR_HEIGHT = 1.15;
export const CLEVIS_HEIGHT = 2.5;
export const CLEVIS_INNER = 1.38;
export const CLEVIS_OUTER = 2.75;
export const KNUCKLE_BOSS_HEIGHT = 8.2;
export const KINGPIN_HEAD_THICKNESS = 1.8;
export const KINGPIN_HEAD_RADIUS = 3.15;
export const SHOULDER_RADIUS = 3.35;
export const SHOULDER_THICKNESS = 1.6;
export const GEAR_MODULE = 0.72;
export const AXLE_GEAR_TEETH = 22;
export const DRIVE_PINION_TEETH = 11;
export const STEER_MODULE = 0.7;
export const STEER_PINION_TEETH = 12;
export const AXLE_GEAR_Z = 7.2;
export const RACK_TOOTH_DEPTH = 1.45;

export function chassisLength(b: ParamValues): number {
  return num(b, 'wheelbase') + 24;
}

export function chassisWidth(b: ParamValues): number {
  return num(b, 'trackWidth') - 22;
}

/** Front nose is narrower so the steered tyres clear the plate at the default lock. */
export function chassisFrontWidth(b: ParamValues): number {
  return Math.max(24, chassisWidth(b) - 10);
}

export function chassisHalfWidthAt(b: ParamValues, x: number): number {
  const rear = chassisWidth(b) / 2;
  const front = chassisFrontWidth(b) / 2;
  const x0 = rearX(b);
  const x1 = frontX(b);
  if (x <= x0) return rear;
  if (x >= x1) return front;
  const t = (x - x0) / Math.max(1, x1 - x0);
  return rear + (front - rear) * t;
}

export function axleLength(b: ParamValues): number {
  return 2 * (halfTrack(b) + WHEEL_WIDTH / 2 + CLIP_THICKNESS + 1.4);
}

export function pitchRadius(teeth: number, module = GEAR_MODULE): number {
  return (module * teeth) / 2;
}

export function axleGearPitchRadius(): number {
  return pitchRadius(AXLE_GEAR_TEETH, GEAR_MODULE);
}

export function drivePinionPitchRadius(): number {
  return pitchRadius(DRIVE_PINION_TEETH, GEAR_MODULE);
}

export function driveCenterDistance(): number {
  return axleGearPitchRadius() + drivePinionPitchRadius();
}

export function steerPinionPitchRadius(): number {
  return pitchRadius(STEER_PINION_TEETH, STEER_MODULE);
}

export function knuckleTopY(): number {
  return KNUCKLE_BOSS_HEIGHT / 2;
}

export function kingpinHeadCenterY(): number {
  return knuckleTopY() + KINGPIN_HEAD_THICKNESS / 2;
}

export function kingpinClipLocalY(): number {
  return knuckleTopY() + KINGPIN_HEAD_THICKNESS + CLIP_THICKNESS / 2;
}

export function hubOuterOffset(): number {
  return WHEEL_WIDTH / 2;
}

export function clipCenterOffset(): number {
  return hubOuterOffset() + CLIP_THICKNESS / 2;
}

export function rackRestX(b: ParamValues): number {
  return frontX(b) - Math.cos(ackermannArmAngle(b)) * ARM_LENGTH - 4;
}

export function rackPitchLocalX(): number {
  return TIE_ROD_THICKNESS / 2 + RACK_TOOTH_DEPTH * 0.5;
}

export function rackBodyY(b: ParamValues): number {
  return chassisCenterY(b) + CHASSIS_THICKNESS / 2 + 2.9;
}

export function steerJointY(b: ParamValues): number {
  return axleY(b) + ARM_THICKNESS / 2 + STEER_COLLAR_HEIGHT + CLEVIS_HEIGHT / 2;
}

export function steerPinionRest(b: ParamValues): Vec3 {
  return [rackRestX(b) + rackPitchLocalX() + steerPinionPitchRadius(), rackBodyY(b), 0];
}

export function rackShiftFromSteer(b: ParamValues, steerInput: number): number {
  const maxSteer = Math.max(1, b.maxSteer ?? 30);
  return clampShift((-steerInput / maxSteer) * RACK_MAX_SHIFT);
}

function clampShift(value: number): number {
  return Math.max(-RACK_MAX_SHIFT, Math.min(RACK_MAX_SHIFT, value));
}

export const STEER_WHEEL_BACK = 13;
export const STEER_WHEEL_RISE = 15;
export const COLUMN_LENGTH = 20;
export const COLUMN_TILT = Math.atan2(STEER_WHEEL_BACK, STEER_WHEEL_RISE);

export function columnBase(b: ParamValues): Vec3 {
  const pinion = steerPinionRest(b);
  return [pinion[0], pinion[1] + 4.4, 0];
}

export function columnTip(b: ParamValues): Vec3 {
  const base = columnBase(b);
  return [
    base[0] - Math.sin(COLUMN_TILT) * COLUMN_LENGTH,
    base[1] + Math.cos(COLUMN_TILT) * COLUMN_LENGTH,
    0,
  ];
}

export function steerShaftLength(): number {
  return Math.hypot(STEER_WHEEL_BACK, STEER_WHEEL_RISE);
}

export function steerShaftTilt(): number {
  return -Math.atan2(STEER_WHEEL_RISE, STEER_WHEEL_BACK);
}

/** Top face of the chassis floor plate, in the same world Y as a part posed on the chassis origin. */
export function chassisDeckTop(b: ParamValues): number {
  return chassisCenterY(b) + CHASSIS_THICKNESS / 2;
}

/** Ride line the springs stand on, below the raised chassis deck. */
export function springBaseY(b: ParamValues): number {
  return axleY(b) - CHASSIS_DROP + CHASSIS_THICKNESS / 2;
}

/** Local Y of axle and kingpin mounts after the chassis is lifted above the motor. */
export function chassisAxleLocalY(b: ParamValues): number {
  return axleY(b) - chassisCenterY(b);
}

export function rearSpringX(b: ParamValues): number {
  return rearX(b) + 16;
}

export function frontSpringX(b: ParamValues): number {
  return frontX(b) - 14;
}

/** Motor sits under the deck, shaft pointing back at the rear axle. */
export const MOTOR_X = -16;
export const MOTOR_SHAFT_PIVOT = 8.2;
export const MOTOR_SHAFT_HALF = 4;
export const DIFF_GEAR_RADIUS = 6.4;

export function motorOutputX(): number {
  return MOTOR_X - MOTOR_SHAFT_PIVOT - MOTOR_SHAFT_HALF;
}

export function diffInputX(b: ParamValues): number {
  return rearX(b) + DIFF_GEAR_RADIUS;
}

/** Driveshaft overlaps the motor shaft and the differential so both joints touch. */
export function driveshaftSpan(b: ParamValues): { mid: number; length: number; front: number; rear: number } {
  const front = motorOutputX() + 1.1;
  const rear = diffInputX(b) - 1.1;
  const length = Math.max(8, front - rear);
  return { front, rear, length, mid: (front + rear) / 2 };
}

export function springPerchLocalY(b: ParamValues): number {
  return chassisDeckTop(b) - springBaseY(b) + 0.2;
}

export function springZ(b: ParamValues, side: -1 | 1): number {
  return side * halfKingpin(b);
}

export function kingpinTrack(b: ParamValues): number {
  return Math.max(28, chassisWidth(b) - 4);
}

export function wheelRadius(b: ParamValues): number {
  return num(b, 'wheelRadius');
}

export function axleY(b: ParamValues): number {
  return wheelRadius(b);
}

export function chassisCenterY(b: ParamValues): number {
  // Lift the deck above the motor so the engine sits visibly under the frame.
  return axleY(b) + 10;
}

export function rearX(b: ParamValues): number {
  return -num(b, 'wheelbase') / 2;
}

export function frontX(b: ParamValues): number {
  return num(b, 'wheelbase') / 2;
}

export function halfTrack(b: ParamValues): number {
  return num(b, 'trackWidth') / 2;
}

export function halfKingpin(b: ParamValues): number {
  return kingpinTrack(b) / 2;
}

export function stubLength(b: ParamValues): number {
  return halfTrack(b) - halfKingpin(b);
}

export function ackermannArmAngle(b: ParamValues): number {
  const amount = num(b, 'ackermann');
  const ideal = Math.atan(halfKingpin(b) / Math.max(1, num(b, 'wheelbase')));
  return amount * ideal;
}

export function num(b: ParamValues, key: string, fallback = 0): number {
  const value = b[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function vec(x: number, y: number, z: number): Vec3 {
  return [x, y, z];
}

export function wheelInnerGap(b: ParamValues): number {
  const innerFace = halfTrack(b) - WHEEL_WIDTH / 2;
  const chassisSide = chassisWidth(b) / 2;
  return innerFace - chassisSide;
}

export function groundClearance(b: ParamValues): number {
  return chassisCenterY(b) - CHASSIS_THICKNESS / 2;
}

export function defaultBuildParams(): Record<string, number> {
  return {
    wheelbase: 90,
    trackWidth: 68,
    wheelRadius: 18,
    axleClearance: 0.3,
    maxSteer: 30,
    ackermann: 1,
    pushImpulse: 1,
  };
}
