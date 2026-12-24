/** Build-to-Drive handover timings from the 2026-12-24 spec. */

export const HANDOVER_FADE_MS = 250;
export const HANDOVER_CHECK_MS = 1000;
export const HANDOVER_ROAD_MS = 1100;
export const HANDOVER_LIVE_MS = HANDOVER_FADE_MS + HANDOVER_CHECK_MS + HANDOVER_ROAD_MS;
export const HANDOVER_CONTROLS_FADE_MS = 200;
export const HANDOVER_REDUCED_MS = 200;
export const HANDOVER_CHECK_DRIVE_MS = 300;
export const HANDOVER_CHECK_STEER_MS = 350;
export const HANDOVER_CHECK_BRAKE_MS = 250;
export const HANDOVER_STEER_DEG = 15;

export type HandoverPhase = 'idle' | 'fade' | 'check' | 'road' | 'reduced' | 'ready';

export interface HandoverCheckMotion {
  steerInput: number;
  rollDistance: number;
  brake: number;
}

export function handoverPhase(elapsedMs: number, reduced: boolean): HandoverPhase {
  if (elapsedMs < 0) return 'idle';
  if (reduced) return elapsedMs >= HANDOVER_REDUCED_MS ? 'ready' : 'reduced';
  if (elapsedMs < HANDOVER_FADE_MS) return 'fade';
  if (elapsedMs < HANDOVER_FADE_MS + HANDOVER_CHECK_MS) return 'check';
  if (elapsedMs < HANDOVER_LIVE_MS) return 'road';
  return 'ready';
}

export function handoverCheckMotion(checkElapsedMs: number, wheelRadius: number): HandoverCheckMotion {
  const turn = Math.PI * 2 * Math.max(1, wheelRadius);
  if (checkElapsedMs <= 0) return { steerInput: 0, rollDistance: 0, brake: 0 };
  if (checkElapsedMs < HANDOVER_CHECK_DRIVE_MS) {
    return {
      steerInput: 0,
      rollDistance: (checkElapsedMs / HANDOVER_CHECK_DRIVE_MS) * turn,
      brake: 0,
    };
  }
  const afterDrive = checkElapsedMs - HANDOVER_CHECK_DRIVE_MS;
  if (afterDrive < HANDOVER_CHECK_STEER_MS) {
    const t = afterDrive / HANDOVER_CHECK_STEER_MS;
    let steer = 0;
    if (t < 1 / 3) steer = -HANDOVER_STEER_DEG * (t * 3);
    else if (t < 2 / 3) steer = -HANDOVER_STEER_DEG + HANDOVER_STEER_DEG * 2 * ((t - 1 / 3) * 3);
    else steer = HANDOVER_STEER_DEG * (1 - (t - 2 / 3) * 3);
    return { steerInput: steer, rollDistance: turn, brake: 0 };
  }
  const afterSteer = afterDrive - HANDOVER_CHECK_STEER_MS;
  if (afterSteer < HANDOVER_CHECK_BRAKE_MS) {
    const t = afterSteer / HANDOVER_CHECK_BRAKE_MS;
    const brake = t < 0.5 ? t * 2 : (1 - t) * 2;
    return { steerInput: 0, rollDistance: turn, brake };
  }
  return { steerInput: 0, rollDistance: turn, brake: 0 };
}

export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
