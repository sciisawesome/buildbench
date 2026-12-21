import { clamp } from './math';

const RAMP_DEG_PER_SEC = 78;
const RETURN_DAMPING = 7.4;

/** Smooth steering ramp toward the held input, then return-to-center damping. */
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
  if (Math.abs(held) > 0.01) {
    const delta = target - safeCurrent;
    const step = Math.sign(delta) * Math.min(Math.abs(delta), RAMP_DEG_PER_SEC * safeDt);
    return clamp(safeCurrent + step, -lock, lock);
  }
  const next = safeCurrent * Math.exp(-RETURN_DAMPING * safeDt);
  return Math.abs(next) < 0.12 ? 0 : clamp(next, -lock, lock);
}

export function clampSteerAngle(steerDeg: number, maxSteer: number): number {
  const lock = Number.isFinite(maxSteer) ? Math.max(0, maxSteer) : 30;
  if (!Number.isFinite(steerDeg)) return 0;
  return clamp(steerDeg, -lock, lock);
}
