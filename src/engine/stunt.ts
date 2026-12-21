import { clamp } from './math';

export const STUNT_SPAWN = { x: 0, z: 0, yaw: 0 } as const;
export const FAN_X = 220;
export const FAN_Z = -78;
export const POTATO_X = 420;
export const RAMP_X = 640;
export const RAMP_LENGTH = 92;
export const RAMP_DEG = 15;
export const CHASM_START = 732;
export const CHASM_END = 868;
export const PAD_X = 920;
export const PAD_LENGTH = 110;
export const POTATO_COUNT = 15;

export interface TuneGeom {
  wheelbase: number;
  trackWidth: number;
  maxSteer: number;
  wheelRadius: number;
}

export interface StuntPotato {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wz: number;
  standing: boolean;
}

export interface StuntPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  travel: number;
  speed: number;
  vy: number;
}

export function potatoRack(): StuntPotato[] {
  const rows = [5, 4, 3, 2, 1];
  const potatoes: StuntPotato[] = [];
  let id = 0;
  for (let row = 0; row < rows.length; row += 1) {
    const count = rows[row] ?? 0;
    const z0 = -((count - 1) * 16) / 2;
    for (let i = 0; i < count; i += 1) {
      potatoes.push({
        id,
        x: POTATO_X + row * 16,
        y: 11,
        z: z0 + i * 16,
        vx: 0,
        vy: 0,
        vz: 0,
        wx: 0,
        wz: 0,
        standing: true,
      });
      id += 1;
    }
  }
  return potatoes;
}

export function windForce(pose: StuntPose, tune: TuneGeom): number {
  if (pose.x < FAN_X - 40 || pose.x > FAN_X + 90) return 0;
  const trackHelp = (tune.trackWidth - 55) / 35;
  const lockPenalty = Math.abs(tune.maxSteer - 28) / 20;
  const stability = clamp(0.55 + trackHelp * 0.45 - lockPenalty * 0.25, 0.28, 1.15);
  return 38 / stability;
}

export function potatoClearance(tune: TuneGeom): number {
  return 10 + (tune.wheelRadius - 12) * 0.55;
}

export function stepPotatoes(
  potatoes: StuntPotato[],
  pose: StuntPose,
  tune: TuneGeom,
  dt: number,
): { potatoes: StuntPotato[]; bowled: number } {
  const reach = 22 + tune.trackWidth * 0.12;
  const clear = potatoClearance(tune);
  let bowled = 0;
  const next = potatoes.map((potato) => {
    const dx = potato.x - pose.x;
    const dz = potato.z - pose.z;
    const dist = Math.hypot(dx, dz);
    let { x, y, z, vx, vy, vz, wx, wz, standing } = potato;
    if (standing && dist < reach && pose.y < clear + 8) {
      standing = false;
      const inv = dist > 0.001 ? 1 / dist : 1;
      vx = dx * inv * (40 + Math.abs(pose.speed) * 0.35);
      vz = dz * inv * (40 + Math.abs(pose.speed) * 0.35);
      vy = 28;
      wx = vz * 0.04;
      wz = -vx * 0.04;
    }
    if (!standing) {
      vy -= 180 * dt;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      if (y < 8) {
        y = 8;
        vy *= -0.28;
        vx *= 0.86;
        vz *= 0.86;
      }
    }
    if (!standing) bowled += 1;
    return { ...potato, x, y, z, vx, vy, vz, wx, wz, standing };
  });
  return { potatoes: next, bowled };
}

export function rampHeight(x: number): number {
  if (x < RAMP_X || x > RAMP_X + RAMP_LENGTH) return 0;
  const t = (x - RAMP_X) / RAMP_LENGTH;
  return Math.tan((RAMP_DEG * Math.PI) / 180) * t * RAMP_LENGTH;
}

export function inChasm(x: number, y: number): boolean {
  return x > CHASM_START && x < CHASM_END && y < 6;
}

export function onFarPad(x: number, z: number, y: number): boolean {
  return x >= CHASM_END && x <= PAD_X + PAD_LENGTH && Math.abs(z) < 48 && y <= 8;
}

export function jumpDistance(launchX: number, landX: number): number {
  return Math.max(0, (landX - launchX) / 100);
}

export function landingStable(tune: TuneGeom, pose: StuntPose): boolean {
  const track = (tune.trackWidth - 55) / 35;
  const lock = 1 - Math.abs(tune.maxSteer - 28) / 24;
  const upright = Math.abs(pose.roll) < 0.55 && Math.abs(pose.pitch) < 0.7;
  return upright && track + lock > 0.55;
}

export function stepStuntPose(
  pose: StuntPose,
  dt: number,
  throttle: number,
  steerDeg: number,
  tune: TuneGeom,
  airborne: boolean,
): StuntPose {
  const wind = windForce(pose, tune);
  let speed = pose.speed;
  if (!airborne) {
    speed += throttle * 86 * dt;
    speed *= throttle === 0 ? 0.985 : 0.997;
    if (throttle < 0) speed *= 0.82;
  }
  speed = clamp(speed, -40, 160);
  const yawRate = airborne ? 0 : (steerDeg * Math.PI) / 180 * (speed / Math.max(40, tune.wheelbase));
  const yaw = pose.yaw + yawRate * dt * 18;
  const headingX = Math.cos(yaw);
  const headingZ = Math.sin(yaw);
  let x = pose.x + headingX * speed * dt;
  let z = pose.z + headingZ * speed * dt + wind * dt;
  let y = pose.y;
  let vy = pose.vy;
  let pitch = 0;
  let roll = clamp((z - pose.z) * 0.02 + wind * 0.004, -0.45, 0.45);

  const ramp = rampHeight(x);
  if (!airborne && ramp > 0) {
    y = ramp + tune.wheelRadius * 0.15;
    pitch = (RAMP_DEG * Math.PI) / 180;
  } else if (airborne || x > RAMP_X + RAMP_LENGTH) {
    vy -= 220 * dt;
    y += vy * dt;
    pitch = clamp(vy / 180, -0.8, 0.55);
  } else {
    y = 0;
    vy = 0;
  }

  if (x > RAMP_X + RAMP_LENGTH - 2 && !airborne && speed > 28) {
    vy = 42 + speed * 0.22;
    y = Math.max(y, rampHeight(RAMP_X + RAMP_LENGTH) + 2);
  }

  return {
    x,
    y,
    z,
    yaw,
    pitch,
    roll,
    travel: pose.travel + Math.abs(speed) * dt,
    speed,
    vy,
  };
}

export function shouldLaunch(pose: StuntPose): boolean {
  return pose.x > RAMP_X + RAMP_LENGTH - 4 && pose.speed > 28;
}

export function crashFromPose(pose: StuntPose, tune: TuneGeom): boolean {
  if (inChasm(pose.x, pose.y)) return true;
  if (pose.y < -8) return true;
  if (Math.abs(pose.roll) > 0.85 || Math.abs(pose.pitch) > 1.05) return true;
  if (pose.x > CHASM_END && !onFarPad(pose.x, pose.z, pose.y) && pose.y <= 1) {
    return !landingStable(tune, pose);
  }
  return false;
}
