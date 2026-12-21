export const WHEEL_VISUAL_LOCK_DEG = 120;
export const STEER_LOCK_DEG = 30;
export const WHEEL_STEER_RATIO = WHEEL_VISUAL_LOCK_DEG / STEER_LOCK_DEG;
export const WHEEL_SPRING_MS = 260;
export const HORIZONTAL_LOCK_PX = 72;
export const HUB_GRAB_RATIO = 0.48;
export const HUB_PAUSE_PX = 6;
export const MAX_CIRCULAR_STEP_DEG = 90;

export type WheelGestureMode = 'horizontal' | 'circular';

export interface WheelGestureState {
  mode: WheelGestureMode;
  startX: number;
  startY: number;
  startWheelDeg: number;
  centerX: number;
  centerY: number;
  radius: number;
  lastAngle: number;
  lastDeltaDeg: number;
  circularTotalDeg: number;
  hubCrossing: boolean;
  wheelDeg: number;
}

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

export function horizontalWheelDeg(startWheelDeg: number, dx: number): number {
  return clampVisualDeg(startWheelDeg + dx * (WHEEL_VISUAL_LOCK_DEG / HORIZONTAL_LOCK_PX));
}

export function beginWheelGesture(options: {
  startX: number;
  startY: number;
  startWheelDeg: number;
  centerX: number;
  centerY: number;
  radius: number;
}): WheelGestureState {
  const radius = Math.max(1, options.radius);
  const startRadius = Math.hypot(options.startX - options.centerX, options.startY - options.centerY);
  const hubGrab = startRadius < HUB_GRAB_RATIO * radius;
  return {
    mode: hubGrab ? 'horizontal' : 'circular',
    startX: options.startX,
    startY: options.startY,
    startWheelDeg: options.startWheelDeg,
    centerX: options.centerX,
    centerY: options.centerY,
    radius,
    lastAngle: pointerAngle(options.startX - options.centerX, options.startY - options.centerY),
    lastDeltaDeg: 0,
    circularTotalDeg: 0,
    hubCrossing: false,
    wheelDeg: clampVisualDeg(options.startWheelDeg),
  };
}

/** Keep coarse atan2 samples from wrapping past ±180° into the opposite steer sign. */
export function stabilizeCircularDelta(deltaDeg: number, lastDeltaDeg: number, wheelDeg: number): number {
  let delta = deltaDeg;
  if (!Number.isFinite(delta)) return 0;
  if (Math.abs(delta) > 180) delta = Math.sign(delta) * (Math.abs(delta) % 360);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  const reversing = lastDeltaDeg !== 0 && Math.sign(delta) !== 0 && Math.sign(delta) !== Math.sign(lastDeltaDeg);
  if (reversing && Math.abs(delta) > MAX_CIRCULAR_STEP_DEG) {
    delta = Math.sign(lastDeltaDeg) * Math.min(Math.abs(delta), MAX_CIRCULAR_STEP_DEG);
  } else if (Math.abs(delta) > MAX_CIRCULAR_STEP_DEG) {
    delta = Math.sign(delta) * MAX_CIRCULAR_STEP_DEG;
  }
  if (wheelDeg <= -WHEEL_VISUAL_LOCK_DEG && delta < 0) return 0;
  if (wheelDeg >= WHEEL_VISUAL_LOCK_DEG && delta > 0) return 0;
  return delta;
}

export function moveWheelGesture(state: WheelGestureState, x: number, y: number): WheelGestureState {
  if (state.mode === 'horizontal') {
    return { ...state, wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX) };
  }

  const radius = Math.hypot(x - state.centerX, y - state.centerY);
  if (radius < HUB_PAUSE_PX) {
    return { ...state, hubCrossing: true, wheelDeg: clampVisualDeg(state.startWheelDeg + state.circularTotalDeg) };
  }
  const angle = pointerAngle(x - state.centerX, y - state.centerY);
  if (state.hubCrossing) {
    return {
      ...state,
      hubCrossing: false,
      lastAngle: angle,
      wheelDeg: clampVisualDeg(state.startWheelDeg + state.circularTotalDeg),
    };
  }
  const rawDeltaDeg = (unwrapRadians(angle - state.lastAngle) * 180) / Math.PI;
  const deltaDeg = stabilizeCircularDelta(rawDeltaDeg, state.lastDeltaDeg, state.wheelDeg);
  const circularTotalDeg = clampVisualDeg(state.circularTotalDeg + deltaDeg);
  const wheelDeg = clampVisualDeg(state.startWheelDeg + circularTotalDeg);
  return {
    ...state,
    lastAngle: angle,
    lastDeltaDeg: deltaDeg === 0 ? state.lastDeltaDeg : deltaDeg,
    circularTotalDeg,
    wheelDeg,
  };
}

export function simulateWheelGesture(
  start: {
    startX: number;
    startY: number;
    startWheelDeg?: number;
    centerX: number;
    centerY: number;
    radius: number;
  },
  points: ReadonlyArray<{ x: number; y: number }>,
): WheelGestureState {
  let state = beginWheelGesture({
    startX: start.startX,
    startY: start.startY,
    startWheelDeg: start.startWheelDeg ?? 0,
    centerX: start.centerX,
    centerY: start.centerY,
    radius: start.radius,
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
