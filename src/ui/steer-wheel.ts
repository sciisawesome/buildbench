export const WHEEL_VISUAL_LOCK_DEG = 120;
export const STEER_LOCK_DEG = 30;
export const WHEEL_STEER_RATIO = WHEEL_VISUAL_LOCK_DEG / STEER_LOCK_DEG;
export const WHEEL_SPRING_MS = 260;
export const HORIZONTAL_LOCK_PX = 72;
export const HUB_GRAB_RATIO = 0.48;
export const HUB_PROMOTE_RATIO = 0.42;
export const ARC_PROMOTE_PX = 6;
export const ARC_PROMOTE_DEG = 12;

export type WheelGestureMode = 'horizontal' | 'circular';

export interface WheelGestureState {
  mode: WheelGestureMode;
  hubGrab: boolean;
  lockedHorizontal: boolean;
  startX: number;
  startY: number;
  startWheelDeg: number;
  centerX: number;
  centerY: number;
  radius: number;
  lastAngle: number;
  circularTotalDeg: number;
  minRadiusSeen: number;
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
  return {
    mode: 'horizontal',
    hubGrab: startRadius < HUB_GRAB_RATIO * radius,
    lockedHorizontal: false,
    startX: options.startX,
    startY: options.startY,
    startWheelDeg: options.startWheelDeg,
    centerX: options.centerX,
    centerY: options.centerY,
    radius,
    lastAngle: pointerAngle(options.startX - options.centerX, options.startY - options.centerY),
    circularTotalDeg: 0,
    minRadiusSeen: startRadius,
    hubCrossing: false,
    wheelDeg: options.startWheelDeg,
  };
}

export function moveWheelGesture(state: WheelGestureState, x: number, y: number): WheelGestureState {
  if (state.hubGrab) {
    return { ...state, mode: 'horizontal', wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX) };
  }

  const radius = Math.hypot(x - state.centerX, y - state.centerY);
  const minRadiusSeen = Math.min(state.minRadiusSeen, radius);
  const tracked = trackCircular(state, x, y, radius);

  if (state.mode === 'circular') {
    const circularTotalDeg = clampVisualDeg(tracked.circularTotalDeg);
    return {
      ...tracked,
      minRadiusSeen,
      mode: 'circular',
      circularTotalDeg,
      wheelDeg: clampVisualDeg(state.startWheelDeg + circularTotalDeg),
    };
  }

  const enteredHub = radius < HUB_PROMOTE_RATIO * state.radius;
  const lockedHorizontal = state.lockedHorizontal || enteredHub;
  const horizontal = {
    ...tracked,
    minRadiusSeen,
    lockedHorizontal,
    mode: 'horizontal' as const,
    wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX),
  };
  if (lockedHorizontal || minRadiusSeen < HUB_PROMOTE_RATIO * state.radius) return horizontal;
  if (!shouldPromoteToCircular(horizontal, x, y)) return horizontal;

  const circularTotalDeg = clampVisualDeg(horizontal.circularTotalDeg);
  return {
    ...horizontal,
    mode: 'circular',
    circularTotalDeg,
    wheelDeg: clampVisualDeg(state.startWheelDeg + circularTotalDeg),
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

function trackCircular(state: WheelGestureState, x: number, y: number, radius: number): WheelGestureState {
  if (radius < HUB_PROMOTE_RATIO * state.radius) {
    return { ...state, hubCrossing: true };
  }
  const angle = pointerAngle(x - state.centerX, y - state.centerY);
  if (state.hubCrossing) {
    return { ...state, hubCrossing: false, lastAngle: angle };
  }
  const deltaDeg = (unwrapRadians(angle - state.lastAngle) * 180) / Math.PI;
  return {
    ...state,
    lastAngle: angle,
    circularTotalDeg: state.circularTotalDeg + deltaDeg,
  };
}

function shouldPromoteToCircular(state: WheelGestureState, x: number, y: number): boolean {
  const towardMidline =
    state.startY > state.centerY
      ? state.startY - y >= ARC_PROMOTE_PX
      : state.startY < state.centerY
        ? y - state.startY >= ARC_PROMOTE_PX
        : false;
  const topBottomArc = towardMidline && Math.abs(state.circularTotalDeg) >= ARC_PROMOTE_DEG;
  const sideArc = Math.abs(y - state.startY) >= ARC_PROMOTE_PX && Math.abs(y - state.startY) > Math.abs(x - state.startX);
  return topBottomArc || sideArc;
}
