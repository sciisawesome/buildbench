import type { CheckResult, ParamValues } from '../framework/types';

export type ExperimentMode =
  | 'idle'
  | 'clean'
  | 'incomplete'
  | 'bind'
  | 'rub'
  | 'lock'
  | 'scrub'
  | 'tip'
  | 'wobble'
  | 'drag';

export interface ExperimentAdvice {
  mode: ExperimentMode;
  note: string;
  canRoll: boolean;
  speedScale: number;
  scrub: number;
  jam: boolean;
  shudder: boolean;
  lean: number;
  wobble: number;
}

function has(installed: readonly string[], id: string): boolean {
  return installed.includes(id);
}

function wheelCount(installed: readonly string[]): number {
  return ['wheel-rl', 'wheel-rr', 'wheel-fl', 'wheel-fr'].filter((id) => has(installed, id)).length;
}

function checkOf(checks: readonly CheckResult[], id: string): CheckResult | undefined {
  return checks.find((item) => item.id === id);
}

export function adviseExperiment(
  installed: readonly string[],
  checks: readonly CheckResult[],
  params: ParamValues,
  steerInput: number,
): ExperimentAdvice {
  void params;
  if (!has(installed, 'chassis')) {
    return idle('Lay the chassis on the assembly mat before driving.');
  }

  const wheels = wheelCount(installed);
  const missingRear = !has(installed, 'rear-axle') || !has(installed, 'wheel-rl') || !has(installed, 'wheel-rr');
  const missingTie = !has(installed, 'rack') || !has(installed, 'link-l') || !has(installed, 'link-r');
  const missingColumn = !has(installed, 'steer-pinion');
  const missingFront = !has(installed, 'wheel-fl') || !has(installed, 'wheel-fr') || !has(installed, 'knuckle-l') || !has(installed, 'knuckle-r');

  const axle = checkOf(checks, 'axle-fit');
  if (axle && axle.level !== 'pass' && has(installed, 'rear-axle')) {
    return {
      mode: 'bind',
      note: 'The axle is binding in the saddles, so the car shudders instead of rolling cleanly.',
      canRoll: true,
      speedScale: 0.18,
      scrub: 0.1,
      jam: false,
      shudder: true,
      lean: 0,
      wobble: 0,
    };
  }

  const lock = checkOf(checks, 'steer-lock');
  const bind = checkOf(checks, 'steer-bind');
  if (Math.abs(steerInput) > 0.5 && ((lock && lock.level === 'blocked') || (bind && bind.level === 'blocked'))) {
    return {
      mode: 'lock',
      note: 'Steering is jammed against the chassis or linkage, so the car stalls and scrubs in place.',
      canRoll: true,
      speedScale: 0.12,
      scrub: 0.4,
      jam: false,
      shudder: true,
      lean: 0,
      wobble: 0.04,
    };
  }

  const rub = checkOf(checks, 'wheel-rub');
  if (rub && rub.level !== 'pass') {
    return {
      mode: 'rub',
      note: 'A tyre is rubbing the chassis, leaving a scrubbed track instead of a clean roll.',
      canRoll: true,
      speedScale: 0.28,
      scrub: 0.45,
      jam: false,
      shudder: true,
      lean: 0,
      wobble: 0,
    };
  }

  if (wheels < 4 || missingRear) {
    const lean = !has(installed, 'wheel-fl') || !has(installed, 'wheel-rl') ? -0.16 : 0.16;
    return {
      mode: 'drag',
      note: wheels < 4
        ? 'A missing wheel lets that corner drop, so the chassis tilts and drags.'
        : 'The rear axle or rear wheels are missing, so the car cannot roll cleanly.',
      canRoll: wheels >= 2 && has(installed, 'rear-axle'),
      speedScale: 0.35,
      scrub: 0.3,
      jam: false,
      shudder: true,
      lean: wheels < 4 ? lean : 0,
      wobble: 0.03,
    };
  }

  if (missingColumn) {
    return {
      mode: 'wobble',
      note: 'No steering pinion mounted — the rack is not controlled',
      canRoll: true,
      speedScale: 0.82,
      scrub: 0.12,
      jam: false,
      shudder: false,
      lean: 0,
      wobble: Math.abs(steerInput) > 0.5 ? 0.1 : 0.04,
    };
  }

  if (missingTie || missingFront) {
    return {
      mode: 'wobble',
      note: missingTie
        ? 'Without the rack and both links the front wheels are uncoupled, so they wobble and toe out.'
        : 'The front steering gear is incomplete, so the nose wanders instead of tracking.',
      canRoll: true,
      speedScale: 0.7,
      scrub: 0.25,
      jam: false,
      shudder: false,
      lean: 0,
      wobble: 0.12,
    };
  }

  const scrub = checkOf(checks, 'ackermann-scrub');
  if (Math.abs(steerInput) > 0.5 && scrub && scrub.level !== 'pass') {
    return {
      mode: 'scrub',
      note: 'Ackermann is off, so the inner tyre scrubs sideways and the tracks drift wide.',
      canRoll: true,
      speedScale: 0.78,
      scrub: 0.4,
      jam: false,
      shudder: false,
      lean: 0,
      wobble: 0,
    };
  }

  const stability = checkOf(checks, 'stability');
  if (Math.abs(steerInput) > 0.5 && stability && stability.level !== 'pass') {
    return {
      mode: 'tip',
      note: 'The narrow track lets the car lean hard through the turn.',
      canRoll: true,
      speedScale: 0.88,
      scrub: 0.08,
      jam: false,
      shudder: false,
      lean: 0.14,
      wobble: 0,
    };
  }

  return {
    mode: 'clean',
    note: Math.abs(steerInput) > 0.5
      ? 'The car is tracking cleanly, with inner and outer tyre arcs on the floor.'
      : 'The car is rolling cleanly across the test floor.',
    canRoll: true,
    speedScale: 1,
    scrub: 0,
    jam: false,
    shudder: false,
    lean: 0,
    wobble: 0,
  };
}

function idle(note: string): ExperimentAdvice {
  return {
    mode: 'idle',
    note,
    canRoll: false,
    speedScale: 0,
    scrub: 0,
    jam: false,
    shudder: false,
    lean: 0,
    wobble: 0,
  };
}

export interface DrivePose {
  x: number;
  z: number;
  yaw: number;
  travel: number;
  speed: number;
}

export function stepDrive(
  pose: DrivePose,
  dt: number,
  advice: ExperimentAdvice,
  wheelbase: number,
  steerInput: number,
  push: number,
  time: number,
  brake = 0,
): DrivePose {
  const shudder = advice.shudder ? Math.sin(time * 28) * 0.55 : 0;
  let speed = pose.speed ?? 0;
  if (!advice.canRoll) {
    return { ...pose, speed: 0, x: pose.x + shudder * 0.12 };
  }
  if (push > 0) speed += 160 * advice.speedScale * dt;
  else if (push < 0) speed += 160 * advice.speedScale * push * dt;
  if (brake > 0) speed *= Math.max(0, 1 - 5.5 * dt);
  else if (push === 0) speed *= Math.exp(-0.72 * dt);
  if (Math.abs(speed) < 1.2 && push === 0) speed = 0;
  speed = Math.max(-40, Math.min(110, speed));
  const dist = speed * dt;
  const wobble = advice.wobble ? Math.sin(time * 9) * advice.wobble : 0;
  const steer = (steerInput * (Math.PI / 180)) + wobble;
  let { x, z, yaw, travel } = pose;
  if (Math.abs(steer) < 0.01) {
    x += Math.cos(yaw) * dist;
    z += Math.sin(yaw) * dist;
  } else {
    const radius = Math.max(36, wheelbase / Math.tan(Math.min(1.2, Math.abs(steer)))) * (1 + advice.scrub);
    yaw += (dist / radius) * Math.sign(steer || 1);
    x += Math.cos(yaw) * dist;
    z += Math.sin(yaw) * dist;
    if (advice.scrub > 0) {
      x += Math.sin(yaw) * dist * advice.scrub * 0.4;
      z -= Math.cos(yaw) * dist * advice.scrub * 0.4;
    }
  }
  travel += dist;
  const next = { x: x + shudder * 0.08, z, yaw, travel, speed };
  if (![next.x, next.z, next.yaw, next.travel, next.speed].every(Number.isFinite)) {
    return { x: pose.x, z: pose.z, yaw: pose.yaw, travel: pose.travel, speed: 0 };
  }
  return next;
}
