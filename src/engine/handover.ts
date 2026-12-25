/** The drive-off: the finished car bounces on its springs, squats, and pulls away onto the road. */

export const HANDOVER_SETTLE_MS = 420;
export const HANDOVER_SQUAT_MS = 330;
export const HANDOVER_GO_MS = 2200;
export const HANDOVER_LIVE_MS = HANDOVER_SETTLE_MS + HANDOVER_SQUAT_MS + HANDOVER_GO_MS;
export const HANDOVER_REDUCED_MS = 200;
/** Gentle enough to hand the driver a car that is already rolling. */
export const DRIVE_OFF_SPEED = 95;
const DRIVE_OFF_THROTTLE = 0.34;
const SQUAT_RAD = 0.05;

export type HandoverPhase = 'idle' | 'settle' | 'squat' | 'go' | 'reduced' | 'ready';

export function handoverPhase(elapsedMs: number, reduced: boolean): HandoverPhase {
  if (elapsedMs < 0) return 'idle';
  if (reduced) return elapsedMs >= HANDOVER_REDUCED_MS ? 'ready' : 'reduced';
  if (elapsedMs < HANDOVER_SETTLE_MS) return 'settle';
  if (elapsedMs < HANDOVER_SETTLE_MS + HANDOVER_SQUAT_MS) return 'squat';
  if (elapsedMs < HANDOVER_LIVE_MS) return 'go';
  return 'ready';
}

/** How far the springs are pushed down after the last part lands. Below 0 is the rebound. */
export function landingBounce(elapsedMs: number): number {
  const t = elapsedMs / HANDOVER_SETTLE_MS;
  if (t <= 0 || t >= 1) return 0;
  return 1.5 * Math.sin(t * Math.PI * 2) * (1 - t);
}

/** Nose-up lean, in radians: winds up before the car moves, then settles as it gathers speed. */
export function launchLean(elapsedMs: number): number {
  const windUp = (elapsedMs - HANDOVER_SETTLE_MS) / HANDOVER_SQUAT_MS;
  if (windUp <= 0) return 0;
  if (windUp < 1) return SQUAT_RAD * easeInOut(windUp);
  const release = (elapsedMs - HANDOVER_SETTLE_MS - HANDOVER_SQUAT_MS) / (HANDOVER_GO_MS * 0.6);
  return SQUAT_RAD * (1 - easeInOut(release));
}

/** Gas for the drive-off. Near zero still holds the speed, where no gas would let the car slow down. */
export function driveOffThrottle(speed: number): number {
  return speed < DRIVE_OFF_SPEED ? DRIVE_OFF_THROTTLE : 1e-6;
}

export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
}

/** Starts and stops more softly than `easeInOut`. */
export function easeSoft(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
