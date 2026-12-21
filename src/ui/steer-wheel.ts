export const WHEEL_VISUAL_LOCK_DEG = 120;
export const STEER_LOCK_DEG = 30;
export const WHEEL_STEER_RATIO = WHEEL_VISUAL_LOCK_DEG / STEER_LOCK_DEG;
export const WHEEL_SPRING_MS = 260;
export const HORIZONTAL_LOCK_PX = 72;
export const HUB_GRAB_RATIO = 0.48;
export const HUB_CROSS_RATIO = 0.25;
export const PENDING_LOCK_PX = 10;
export const HORIZONTAL_SLIDE_RATIO = 2.2;

export type WheelGestureMode = 'pending' | 'horizontal' | 'circular';

export interface WheelGestureState {
  mode: WheelGestureMode;
  startX: number;
  startY: number;
  startWheelDeg: number;
  centerX: number;
  centerY: number;
  radius: number;
  lastAngle: number;
  circularDeg: number;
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
    mode: hubGrab ? 'horizontal' : 'pending',
    startX: options.startX,
    startY: options.startY,
    startWheelDeg: options.startWheelDeg,
    centerX: options.centerX,
    centerY: options.centerY,
    radius,
    lastAngle: pointerAngle(options.startX - options.centerX, options.startY - options.centerY),
    circularDeg: options.startWheelDeg,
    hubCrossing: false,
    wheelDeg: options.startWheelDeg,
  };
}

export function moveWheelGesture(state: WheelGestureState, x: number, y: number): WheelGestureState {
  const dx = x - state.startX;
  const dy = y - state.startY;
  const travel = Math.hypot(dx, dy);

  if (state.mode === 'horizontal') {
    return { ...state, wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX) };
  }

  if (state.mode === 'pending') {
    if (travel < PENDING_LOCK_PX) return { ...state, wheelDeg: state.startWheelDeg };
    if (Math.abs(dx) >= HORIZONTAL_SLIDE_RATIO * Math.abs(dy)) {
      return {
        ...state,
        mode: 'horizontal',
        wheelDeg: horizontalWheelDeg(state.startWheelDeg, x - state.startX),
      };
    }
    return applyCircularSample(
      {
        ...state,
        mode: 'circular',
        lastAngle: pointerAngle(state.startX - state.centerX, state.startY - state.centerY),
        circularDeg: state.startWheelDeg,
        hubCrossing: false,
      },
      x,
      y,
    );
  }

  return applyCircularSample(state, x, y);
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

function applyCircularSample(state: WheelGestureState, x: number, y: number): WheelGestureState {
  const radius = Math.hypot(x - state.centerX, y - state.centerY);
  if (radius < HUB_CROSS_RATIO * state.radius) {
    return { ...state, hubCrossing: true, wheelDeg: clampVisualDeg(state.circularDeg) };
  }
  const angle = pointerAngle(x - state.centerX, y - state.centerY);
  if (state.hubCrossing) {
    return {
      ...state,
      hubCrossing: false,
      lastAngle: angle,
      wheelDeg: clampVisualDeg(state.circularDeg),
    };
  }
  const deltaDeg = (unwrapRadians(angle - state.lastAngle) * 180) / Math.PI;
  const circularDeg = state.circularDeg + deltaDeg;
  return {
    ...state,
    lastAngle: angle,
    circularDeg,
    wheelDeg: clampVisualDeg(circularDeg),
  };
}
