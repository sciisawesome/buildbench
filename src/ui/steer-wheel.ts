export const WHEEL_VISUAL_LOCK_DEG = 120;
export const STEER_LOCK_DEG = 30;
export const WHEEL_STEER_RATIO = WHEEL_VISUAL_LOCK_DEG / STEER_LOCK_DEG;
export const WHEEL_SPRING_MS = 260;
export const HORIZONTAL_LOCK_PX = 38;

export interface WheelGestureState {
  startX: number;
  startY: number;
  startWheelDeg: number;
  wheelDeg: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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

export function horizontalWheelDeg(startWheelDeg: number, dx: number): number {
  return clampVisualDeg(startWheelDeg + dx * (WHEEL_VISUAL_LOCK_DEG / HORIZONTAL_LOCK_PX));
}

export function beginWheelGesture(options: {
  startX: number;
  startY: number;
  startWheelDeg: number;
}): WheelGestureState {
  return {
    startX: options.startX,
    startY: options.startY,
    startWheelDeg: clampVisualDeg(options.startWheelDeg),
    wheelDeg: clampVisualDeg(options.startWheelDeg),
  };
}

export function moveWheelGesture(state: WheelGestureState, x: number, _y: number): WheelGestureState {
  return { ...state, wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX) };
}

export function simulateWheelGesture(
  start: {
    startX: number;
    startY: number;
    startWheelDeg?: number;
  },
  points: ReadonlyArray<{ x: number; y: number }>,
): WheelGestureState {
  let state = beginWheelGesture({
    startX: start.startX,
    startY: start.startY,
    startWheelDeg: start.startWheelDeg ?? 0,
  });
  for (const point of points) state = moveWheelGesture(state, point.x, point.y);
  return state;
}

export function springVisualDeg(startVisual: number, elapsedMs: number, durationMs = WHEEL_SPRING_MS): number {
  if (elapsedMs <= 0) return startVisual;
  if (elapsedMs >= durationMs) return 0;
  const t = elapsedMs / durationMs;
  const eased = 1 - (1 - t) ** 3;
  const next = startVisual * (1 - eased);
  return Math.abs(next) < 0.08 ? 0 : next;
}
