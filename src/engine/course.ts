import { defaultBuildParams } from './layout';

/** World units are millimetres. Default wheelbase is 90 mm. */
export const DEFAULT_WHEELBASE_MM = defaultBuildParams().wheelbase ?? 90;
export const CONE_SPACING_MM = 220;
export const CONE_A = { x: -110, z: 0 } as const;
export const CONE_B = { x: 110, z: 0 } as const;
export const CONE_HEIGHT_MM = 28;
export const CONE_BASE_RADIUS_MM = 12;
export const COURSE_SPAWN = { x: 0, z: 110, yaw: Math.PI } as const;
export const BARRIER_X = 220;
export const BARRIER_THICKNESS_MM = 18;
export const CONE_TILT_RAD = (18 * Math.PI) / 180;
export const CONE_RIGHTING_S = 1.8;
export const CRASH_SETUP_S = 0.4;
export const CRASH_LAUNCH_S = 1.4;
export const CRASH_IMPACT_S = 3.2;
export const CRASH_SLOWMO = 0.2;

export function coneSpacingRatio(wheelbase = DEFAULT_WHEELBASE_MM): number {
  return CONE_SPACING_MM / Math.max(1, wheelbase);
}

/** Chassis-center X that parks the nose and front-tire leading edge flush on the barrier face. */
export function crashImpactX(wheelbase: number, wheelRadius: number): number {
  const chassisNose = (wheelbase + 24) / 2;
  const tireLead = wheelbase / 2 + wheelRadius;
  return BARRIER_X - BARRIER_THICKNESS_MM / 2 - Math.max(chassisNose, tireLead);
}

export function passengerIntegrityPercent(wheelbase: number, wheelRadius: number): number {
  const wb = (wheelbase - 90) / 30;
  const wr = (wheelRadius - 18) / 6;
  const raw = Math.round(14 - wb * 2.2 - wr * 1.4);
  return Math.max(11, Math.min(19, raw));
}

export function figureEightPoint(t: number): { x: number; z: number } {
  const a = 168;
  const s = Math.sin(t);
  const c = Math.cos(t);
  const d = 1 + s * s;
  return { x: (a * c) / d, z: (a * s * c) / d };
}
