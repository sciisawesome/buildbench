import { clamp } from './math';

const RETURN_DAMPING = 12;

/** Held steer snaps to the commanded lock on the next step; release still damps home. */
export function stepSteerAngle(
  current: number,
  input: number,
  maxSteer: number,
  dt: number,
): number {
  const lock = Number.isFinite(maxSteer) ? Math.max(0, maxSteer) : 30;
  const safeCurrent = Number.isFinite(current) ? current : 0;
  const safeDt = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
  const held = clamp(Number.isFinite(input) ? input : 0, -1, 1);
  const target = held * lock;
  if (Math.abs(held) > 0.01) return clamp(target, -lock, lock);
  const next = safeCurrent * Math.exp(-RETURN_DAMPING * safeDt);
  return Math.abs(next) < 0.12 ? 0 : clamp(next, -lock, lock);
}

export function clampSteerAngle(steerDeg: number, maxSteer: number): number {
  const lock = Number.isFinite(maxSteer) ? Math.max(0, maxSteer) : 30;
  if (!Number.isFinite(steerDeg)) return 0;
  return clamp(steerDeg, -lock, lock);
}
