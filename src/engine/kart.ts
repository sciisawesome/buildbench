import { clamp } from './math';
import {
  boostStripSamples,
  projectRoad,
  roadHalfWidth,
  roadLength,
  stepRoadPose,
  TREAD_LIFT,
  wheelPlants,
  type RoadPose,
} from './road';
import type { TuneGeom } from './stunt';

export const HOP_S = 0.14;
export const HOP_MM = 12;
export const SLIP_MIN = (18 * Math.PI) / 180;
export const SLIP_MAX = (26 * Math.PI) / 180;
export const TIER1_S = 0.8;
export const TIER2_S = 1.9;
export const MINI_S = 0.75;
export const MINI_BOOST = 0.28;
export const SUPER_S = 1.35;
export const SUPER_BOOST = 0.45;
export const STRIP_S = 0.9;
export const STRIP_BOOST = 0.4;
const LOOK_DRIFT = (6 * Math.PI) / 180;
const LOOK_TURN = (5 * Math.PI) / 180;
const ROLL_DRIFT = (5.5 * Math.PI) / 180;
const ROLL_TURN = (4.5 * Math.PI) / 180;
const FOV_KICK = 5.5;

export interface KartInput {
  throttle: number;
  steerDeg: number;
  drift: boolean;
  maxSteer: number;
}

export interface KartState {
  drifting: boolean;
  driftTime: number;
  slipSign: number;
  hopT: number;
  hopping: boolean;
  hopMm: number;
  slip: number;
  charge: 0 | 1 | 2;
  turboTier: 0 | 1 | 2;
  turboLeft: number;
  stripLeft: number;
  stripReady: boolean[];
  lap: number;
  lapTime: number;
  best: number | null;
  s: number;
  lapArmed: boolean;
  lapClock: boolean;
  curbPulse: number;
  landPulse: number;
  lookAhead: number;
  roll: number;
  fovKick: number;
  boost: number;
  dust: boolean;
  spark: 0 | 1 | 2;
}

export function createKart(s = 0): KartState {
  return {
    drifting: false,
    driftTime: 0,
    slipSign: 1,
    hopT: 0,
    hopping: false,
    hopMm: 0,
    slip: 0,
    charge: 0,
    turboTier: 0,
    turboLeft: 0,
    stripLeft: 0,
    stripReady: [true, true, true],
    lap: 1,
    lapTime: 0,
    best: null,
    s,
    lapArmed: false,
    lapClock: false,
    curbPulse: 0,
    landPulse: 0,
    lookAhead: 0,
    roll: 0,
    fovKick: 0,
    boost: 0,
    dust: false,
    spark: 0,
  };
}

export function formatLapTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const remain = safe - minutes * 60;
  const whole = Math.floor(remain);
  const tenth = Math.min(9, Math.floor((remain - whole) * 10 + 1e-6));
  return `${String(minutes).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenth}`;
}

function damp(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function loopGap(a: number, b: number, length: number): number {
  const delta = Math.abs(a - b);
  return Math.min(delta, length - delta);
}

function slidePose(from: RoadPose, moved: RoadPose, slip: number, hopMm: number, tune: TuneGeom): RoadPose {
  if (Math.abs(slip) <= 0.02 && hopMm === 0) return moved;
  let x = moved.x;
  let z = moved.z;
  if (Math.abs(slip) > 0.02) {
    const dx = moved.x - from.x;
    const dz = moved.z - from.z;
    const c = Math.cos(slip);
    const s = Math.sin(slip);
    x = from.x + dx * c - dz * s;
    z = from.z + dx * s + dz * c;
    const limit = roadHalfWidth(tune.trackWidth) - tune.trackWidth / 2 - 8;
    let near = projectRoad(x, z);
    if (Math.abs(near.lateral) > limit) {
      const clamped = Math.sign(near.lateral || 1) * limit;
      x = near.x + near.nx * clamped;
      z = near.z + near.nz * clamped;
      near = projectRoad(x, z);
    }
  }
  const near = projectRoad(x, z);
  return {
    ...moved,
    x,
    z,
    y: near.height + TREAD_LIFT + hopMm,
    plants: wheelPlants(x, z, moved.yaw, tune, near.height),
  };
}

export function stepKart(
  pose: RoadPose,
  kart: KartState,
  dt: number,
  input: KartInput,
  tune: TuneGeom,
): { pose: RoadPose; kart: KartState } {
  const safeDt = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
  const next: KartState = { ...kart, stripReady: kart.stripReady.slice() };
  const steer = Number.isFinite(input.steerDeg) ? input.steerDeg : 0;
  const maxSteer = Math.max(1, input.maxSteer || 30);
  const held = Boolean(input.drift);
  const drifting = held && (pose.speed > 8 || kart.drifting);
  const started = drifting && !kart.drifting;

  if (started) {
    next.hopping = true;
    next.hopT = 0;
    next.driftTime = 0;
    if (Math.abs(steer) > 3) next.slipSign = Math.sign(steer);
  }

  if (drifting && Math.abs(steer) > 3) {
    next.driftTime = started ? safeDt : kart.driftTime + safeDt;
    const ease = clamp(next.driftTime / HOP_S, 0, 1);
    const amount = clamp(Math.abs(steer) / maxSteer, 0, 1);
    const mag = SLIP_MIN + (SLIP_MAX - SLIP_MIN) * amount;
    next.slip = -next.slipSign * mag * ease;
    next.charge = next.driftTime >= TIER2_S ? 2 : next.driftTime >= TIER1_S ? 1 : 0;
  } else if (!drifting && kart.drifting) {
    if (kart.driftTime >= TIER2_S) {
      next.turboTier = 2;
      next.turboLeft = SUPER_S;
    } else if (kart.driftTime >= TIER1_S) {
      next.turboTier = 1;
      next.turboLeft = MINI_S;
    } else {
      next.turboTier = 0;
      next.turboLeft = 0;
    }
    next.driftTime = 0;
    next.charge = 0;
    next.slip = 0;
  } else if (!drifting) {
    next.driftTime = 0;
    next.charge = 0;
    next.slip = 0;
  }

  if (next.hopping) {
    next.hopT += safeDt;
    const u = next.hopT / HOP_S;
    if (u >= 1) {
      next.hopping = false;
      next.hopMm = 0;
      next.landPulse = 1;
    } else if (u >= 0.28 && u <= 0.72) next.hopMm = HOP_MM;
    else {
      const edge = u < 0.5 ? u / 0.28 : (1 - u) / 0.28;
      next.hopMm = HOP_MM * Math.sin(edge * Math.PI * 0.5);
    }
  } else next.hopMm = 0;

  const length = roadLength();
  const preview = projectRoad(
    pose.x + Math.cos(pose.yaw) * Math.max(pose.speed, 12) * safeDt,
    pose.z + Math.sin(pose.yaw) * Math.max(pose.speed, 12) * safeDt,
  );
  boostStripSamples().forEach((strip, index) => {
    const along = loopGap(preview.s, strip.s, length);
    if (along < 36 && pose.speed > 10 && next.stripReady[index]) {
      next.stripLeft = Math.max(next.stripLeft, STRIP_S);
      next.stripReady[index] = false;
    } else if (along > 150) next.stripReady[index] = true;
  });

  let boost = 0;
  if (next.turboLeft > 0) boost = Math.max(boost, next.turboTier === 2 ? SUPER_BOOST : MINI_BOOST);
  if (next.stripLeft > 0) boost = Math.max(boost, STRIP_BOOST);
  next.boost = boost;

  const throttle = drifting ? Math.max(0.85, input.throttle) : input.throttle;
  let moved = stepRoadPose(pose, safeDt, throttle, steer, tune, {
    yawScale: drifting ? 0.82 : 1.58,
    speedScale: 1 + boost,
    curbBlend: 0.07,
  });
  moved = slidePose(pose, moved, next.slip, next.hopMm, tune);
  const planted = projectRoad(moved.x, moved.z);
  const edge = roadHalfWidth(tune.trackWidth) - tune.trackWidth / 2 - 8;
  if (Math.abs(planted.lateral) > edge * 0.9) next.curbPulse = 1;

  const crossed = next.lapArmed && kart.s > length - 140 && planted.s < 140 && moved.speed > 6;
  if (crossed) {
    next.best = next.best == null ? next.lapTime : Math.min(next.best, next.lapTime);
    next.lap += 1;
    next.lapTime = 0;
    next.lapArmed = false;
  } else if (next.lapClock) next.lapTime += safeDt;
  if (!next.lapClock && Math.abs(moved.speed) > 0.8) next.lapClock = true;
  if (planted.s > 280) next.lapArmed = true;
  next.s = planted.s;

  if (next.turboLeft > 0) next.turboLeft = Math.max(0, next.turboLeft - safeDt);
  if (next.turboLeft === 0 && !drifting) next.turboTier = 0;
  if (next.stripLeft > 0) next.stripLeft = Math.max(0, next.stripLeft - safeDt);
  next.curbPulse = Math.max(0, next.curbPulse - safeDt * 3.4);
  next.landPulse = Math.max(0, next.landPulse - safeDt * 4.2);

  const turning = Math.abs(steer) > 8;
  const lookTarget = drifting ? next.slipSign * LOOK_DRIFT : turning ? Math.sign(steer || 1) * LOOK_TURN : 0;
  next.lookAhead = damp(kart.lookAhead, lookTarget, safeDt, 8);
  const rollSign = drifting ? next.slipSign : Math.sign(steer || 1);
  const rollTarget = (drifting || turning) && Math.abs(steer) > 3
    ? -rollSign * (drifting ? ROLL_DRIFT : ROLL_TURN) * clamp(Math.abs(steer) / maxSteer, 0.45, 1)
    : 0;
  next.roll = damp(kart.roll, rollTarget, safeDt, 7);
  next.fovKick = damp(kart.fovKick, boost > 0 ? FOV_KICK : 0, safeDt, 6);
  next.drifting = drifting;
  next.dust = drifting && next.hopMm < 6;
  next.spark = drifting ? next.charge : 0;
  return { pose: { ...moved, roll: next.roll, pitch: 0 }, kart: next };
}
