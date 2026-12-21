import { defaultBuildParams } from './layout';

/** World units are millimetres. Default wheelbase is 90 mm. */
export const DEFAULT_WHEELBASE_MM = defaultBuildParams().wheelbase ?? 90;
export const CONE_SPACING_MM = 440;
export const CONE_HALF_SPACING_MM = CONE_SPACING_MM / 2;
export const CONE_A = { x: -CONE_HALF_SPACING_MM, z: 0 } as const;
export const CONE_B = { x: CONE_HALF_SPACING_MM, z: 0 } as const;
export const LOOP_RADIUS_MM = 185;
export const CONE_HEIGHT_MM = 28;
export const CONE_BASE_RADIUS_MM = 12;
/** Beside the crossover, facing −X, with the chassis clear of the chalk and both cones. */
export const COURSE_SPAWN = { x: 0, z: 250, yaw: Math.PI } as const;
export const BARRIER_X = 220;
export const BARRIER_THICKNESS_MM = 18;
export const CONE_TILT_RAD = (18 * Math.PI) / 180;
export const CONE_RIGHTING_S = 1.8;
export const CRASH_SETUP_S = 0.4;
export const CRASH_LAUNCH_S = 1.4;
export const CRASH_IMPACT_S = 3.2;
export const CRASH_SLOWMO = 0.2;

const LOOP_D = CONE_HALF_SPACING_MM;
const LOOP_R = LOOP_RADIUS_MM;
const TANGENT_ALPHA = Math.asin(LOOP_R / LOOP_D);
const TANGENT_LEN = Math.sqrt(LOOP_D * LOOP_D - LOOP_R * LOOP_R);
const ARC_SWEEP = Math.PI + 2 * TANGENT_ALPHA;
const ARC_LEN = LOOP_R * ARC_SWEEP;
const SEG_OUT = TANGENT_LEN;
const SEG_ARC_B = ARC_LEN;
const SEG_CROSS = 2 * TANGENT_LEN;
const SEG_ARC_A = ARC_LEN;
const SEG_BACK = TANGENT_LEN;
export const FIGURE_EIGHT_LENGTH_MM = SEG_OUT + SEG_ARC_B + SEG_CROSS + SEG_ARC_A + SEG_BACK;

const COS_ALPHA = Math.cos(TANGENT_ALPHA);
const SIN_ALPHA = Math.sin(TANGENT_ALPHA);
const TB_UPPER = { x: LOOP_D * COS_ALPHA * COS_ALPHA, z: LOOP_D * COS_ALPHA * SIN_ALPHA };
const TB_LOWER = { x: LOOP_D * COS_ALPHA * COS_ALPHA, z: -LOOP_D * COS_ALPHA * SIN_ALPHA };
const TA_UPPER = { x: -LOOP_D * COS_ALPHA * COS_ALPHA, z: LOOP_D * COS_ALPHA * SIN_ALPHA };
const TA_LOWER = { x: -LOOP_D * COS_ALPHA * COS_ALPHA, z: -LOOP_D * COS_ALPHA * SIN_ALPHA };
const ARC_B_START = Math.PI / 2 + TANGENT_ALPHA;
const ARC_A_START = Math.PI / 2 - TANGENT_ALPHA;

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

function wrapUnit(t: number): number {
  if (!Number.isFinite(t)) return 0;
  const wrapped = t - Math.floor(t);
  return wrapped;
}

function lerpPoint(
  a: { x: number; z: number },
  b: { x: number; z: number },
  u: number,
): { x: number; z: number } {
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u };
}

function arcPoint(cx: number, angle: number): { x: number; z: number } {
  return { x: cx + LOOP_R * Math.cos(angle), z: LOOP_R * Math.sin(angle) };
}

/**
 * Arc-length figure-8 for t ∈ [0, 1]:
 * tangent out → outside arc around Cone B → tangent through the origin →
 * outside arc around Cone A → tangent back to the origin.
 * Straight segments have infinite curvature radius; both arcs keep radius 185 mm.
 */
export function figureEightPoint(t: number): { x: number; z: number } {
  const s = wrapUnit(t) * FIGURE_EIGHT_LENGTH_MM;
  if (s <= SEG_OUT) {
    return lerpPoint({ x: 0, z: 0 }, TB_UPPER, SEG_OUT === 0 ? 0 : s / SEG_OUT);
  }
  if (s <= SEG_OUT + SEG_ARC_B) {
    const u = (s - SEG_OUT) / SEG_ARC_B;
    return arcPoint(LOOP_D, ARC_B_START - u * ARC_SWEEP);
  }
  if (s <= SEG_OUT + SEG_ARC_B + SEG_CROSS) {
    const u = (s - SEG_OUT - SEG_ARC_B) / SEG_CROSS;
    return lerpPoint(TB_LOWER, TA_UPPER, u);
  }
  if (s <= SEG_OUT + SEG_ARC_B + SEG_CROSS + SEG_ARC_A) {
    const u = (s - SEG_OUT - SEG_ARC_B - SEG_CROSS) / SEG_ARC_A;
    return arcPoint(-LOOP_D, ARC_A_START + u * ARC_SWEEP);
  }
  const u = (s - SEG_OUT - SEG_ARC_B - SEG_CROSS - SEG_ARC_A) / SEG_BACK;
  return lerpPoint(TA_LOWER, { x: 0, z: 0 }, Math.min(1, u));
}
