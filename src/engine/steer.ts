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
  const held = clamp(input, -1, 1);
  const target = held * maxSteer;
  if (Math.abs(held) > 0.01) {
    const delta = target - current;
    const step = Math.sign(delta) * Math.min(Math.abs(delta), RAMP_DEG_PER_SEC * dt);
    return clamp(current + step, -maxSteer, maxSteer);
  }
  const next = current * Math.exp(-RETURN_DAMPING * dt);
  return Math.abs(next) < 0.12 ? 0 : next;
}
