export const WHEEL_VISUAL_LOCK_DEG = 120;
export const STEER_LOCK_DEG = 30;
export const WHEEL_STEER_RATIO = WHEEL_VISUAL_LOCK_DEG / STEER_LOCK_DEG;
export const WHEEL_SPRING_MS = 260;
export const HORIZONTAL_PX_PER_VISUAL_DEG = 0.78;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function unwrapRadians(delta: number): number {
  let next = delta;
  while (next > Math.PI) next -= Math.PI * 2;
  while (next < -Math.PI) next += Math.PI * 2;
  return next;
}

export function visualToSteerDeg(visualDeg: number, maxSteer = STEER_LOCK_DEG): number {
  return clamp(visualDeg / WHEEL_STEER_RATIO, -maxSteer, maxSteer);
}

export function steerToVisualDeg(steerDeg: number, maxSteer = STEER_LOCK_DEG): number {
  const lock = Math.max(0.0001, maxSteer);
  return clamp((steerDeg / lock) * WHEEL_VISUAL_LOCK_DEG, -WHEEL_VISUAL_LOCK_DEG, WHEEL_VISUAL_LOCK_DEG);
}

export function visualToSteerAxis(visualDeg: number): number {
  return clamp(visualDeg / WHEEL_VISUAL_LOCK_DEG, -1, 1);
}

export function clampVisualDeg(visualDeg: number): number {
  return clamp(visualDeg, -WHEEL_VISUAL_LOCK_DEG, WHEEL_VISUAL_LOCK_DEG);
}

export function pointerAngle(dx: number, dy: number): number {
  return Math.atan2(dy, dx);
}

export function startsNearCenterOrTop(
  startX: number,
  startY: number,
  centerX: number,
  centerY: number,
  radius: number,
): boolean {
  const dx = startX - centerX;
  const dy = startY - centerY;
  const dist = Math.hypot(dx, dy);
  const nearCenter = dist < Math.max(16, radius * 0.34);
  const nearTop = startY < centerY - radius * 0.22 && Math.abs(dx) < radius * 0.58;
  return nearCenter || nearTop;
}

export function blendWheelVisual(options: {
  startVisual: number;
  circularVisual: number;
  horizontalDx: number;
  orbitDeg: number;
  forgive: boolean;
}): number {
  const horizontal = clampVisualDeg(options.startVisual + options.horizontalDx / HORIZONTAL_PX_PER_VISUAL_DEG);
  if (!options.forgive) return clampVisualDeg(options.circularVisual);
  const orbitWeight = clamp(Math.abs(options.orbitDeg) / 16, 0, 1);
  return clampVisualDeg(horizontal * (1 - orbitWeight) + options.circularVisual * orbitWeight);
}

export function springVisualDeg(startVisual: number, elapsedMs: number, durationMs = WHEEL_SPRING_MS): number {
  if (elapsedMs <= 0) return startVisual;
  if (elapsedMs >= durationMs) return 0;
  const t = elapsedMs / durationMs;
  const eased = 1 - (1 - t) ** 3;
  const next = startVisual * (1 - eased);
  return Math.abs(next) < 0.08 ? 0 : next;
}
