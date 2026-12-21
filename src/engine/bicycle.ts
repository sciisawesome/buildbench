import { headingFromYaw } from './drive-heading';
import { clamp } from './math';

/** Maximum road-wheel steer used by the kinematic bicycle model. */
export const ROAD_STEER_LOCK_DEG = 24;
/** Maps cockpit lock onto a gentler road-wheel angle. */
export const STEER_GAIN = 0.8;
/** Below this forward speed the car cannot yaw. */
export const YAW_SPEED_EPS = 1.25;
/** How quickly lateral velocity aligns with the nose. */
export const LATERAL_GRIP = 11;

export function effectiveWheelbase(wheelbase: number): number {
  const length = Number.isFinite(wheelbase) ? wheelbase : 90;
  return Math.max(148, length * 1.72);
}

export function roadWheelSteerDeg(steerDeg: number): number {
  const commanded = Number.isFinite(steerDeg) ? steerDeg : 0;
  return clamp(commanded * STEER_GAIN, -ROAD_STEER_LOCK_DEG, ROAD_STEER_LOCK_DEG);
}

/** yawRate = (forwardSpeed / effectiveWheelbase) * tan(steerAngle) */
export function bicycleYawRate(forwardSpeed: number, steerDeg: number, wheelbase: number): number {
  if (!Number.isFinite(forwardSpeed) || Math.abs(forwardSpeed) < YAW_SPEED_EPS) return 0;
  const road = roadWheelSteerDeg(steerDeg) * (Math.PI / 180);
  return (forwardSpeed / effectiveWheelbase(wheelbase)) * Math.tan(road);
}

export function alignVelocity(
  vx: number,
  vz: number,
  yaw: number,
  speed: number,
  dt: number,
): { vx: number; vz: number } {
  const heading = headingFromYaw(yaw);
  const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const grip = 1 - Math.exp(-LATERAL_GRIP * safeDt);
  const safeVx = Number.isFinite(vx) ? vx : 0;
  const safeVz = Number.isFinite(vz) ? vz : 0;
  const safeSpeed = Number.isFinite(speed) ? speed : 0;
  return {
    vx: safeVx + (heading.x * safeSpeed - safeVx) * grip,
    vz: safeVz + (heading.z * safeSpeed - safeVz) * grip,
  };
}
