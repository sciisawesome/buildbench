import { isOverEdge, pastEdge } from './fall';
import { clamp } from './math';
import {
  projectRoad,
  ROAD_MAX_SPEED,
  speedShare,
  START_LINE_S,
  stepRoadPose,
  type RoadPose,
} from './road';
import type { TuneGeom } from './stunt';

const LOOK_TURN = (5 * Math.PI) / 180;
/** The same steering turns the car less at speed, so a key tap on the straight is a nudge and not a swerve. */
const YAW_SLOW = 1.58;
const YAW_FAST = 1.15;
/** Degrees the view widens by at top speed. */
const SPEED_FOV = 6;
const RUSH_FOV = 9;
const ROLL_TURN = (4.5 * Math.PI) / 180;

export interface KartInput {
  throttle: number;
  steerDeg: number;
  drift?: boolean;
  maxSteer: number;
  /** Turns the car this much harder for the same steering. */
  grip?: number;
  topSpeed?: number;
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
  lap: number;
  lapTime: number;
  best: number | null;
  s: number;
  lapArmed: boolean;
  lapClock: boolean;
  curbPulse: number;
  overEdge: boolean;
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
    lap: 1,
    lapTime: 0,
    best: null,
    s,
    lapArmed: false,
    lapClock: false,
    curbPulse: 0,
    overEdge: false,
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

/** Below about 4 m/s the handling is unchanged. */
function fastShare(speed: number): number {
  return clamp((speedShare(speed) - 0.4) / 0.6, 0, 1);
}

export function yawScaleAt(speed: number): number {
  return YAW_SLOW + (YAW_FAST - YAW_SLOW) * fastShare(speed);
}

export function stepKart(
  pose: RoadPose,
  kart: KartState,
  dt: number,
  input: KartInput,
  tune: TuneGeom,
): { pose: RoadPose; kart: KartState } {
  const safeDt = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
  const next: KartState = { ...kart };
  const steer = Number.isFinite(input.steerDeg) ? input.steerDeg : 0;
  const maxSteer = Math.max(1, input.maxSteer || 30);

  next.drifting = false;
  next.driftTime = 0;
  next.slip = 0;
  next.charge = 0;
  next.turboTier = 0;
  next.turboLeft = 0;
  next.hopping = false;
  next.hopT = 0;
  next.hopMm = 0;
  next.boost = 0;
  next.dust = false;
  next.spark = 0;

  const fast = fastShare(pose.speed);
  const moved = stepRoadPose(pose, safeDt, input.throttle, steer, tune, {
    yawScale: yawScaleAt(pose.speed) * (input.grip ?? 1),
    speedScale: 1,
    topSpeed: input.topSpeed,
    open: true,
  });
  const planted = projectRoad(moved.x, moved.z);
  const over = pastEdge(planted.s, planted.lateral).past + tune.trackWidth / 2;
  if (over > -4) next.curbPulse = 1;
  next.overEdge = isOverEdge(planted.lateral, tune.trackWidth, planted.s);

  const atLine = kart.s < START_LINE_S && planted.s >= START_LINE_S && planted.s - kart.s < 140;
  const crossed = next.lapArmed && atLine && moved.speed > 6;
  if (crossed) {
    next.best = next.best == null ? next.lapTime : Math.min(next.best, next.lapTime);
    next.lap += 1;
    next.lapTime = 0;
    next.lapArmed = false;
  } else if (next.lapClock) next.lapTime += safeDt;
  if (atLine) next.lapClock = true;
  if (planted.s > START_LINE_S + 280) next.lapArmed = true;
  next.s = planted.s;

  next.curbPulse = Math.max(0, next.curbPulse - safeDt * 3.4);
  next.landPulse = Math.max(0, next.landPulse - safeDt * 4.2);

  const turning = Math.abs(steer) > 8;
  const lookTarget = turning ? Math.sign(steer || 1) * LOOK_TURN : 0;
  next.lookAhead = damp(kart.lookAhead, lookTarget, safeDt, 8);
  const rollSign = Math.sign(steer || 1);
  const rollTarget = turning && Math.abs(steer) > 3
    ? -rollSign * ROLL_TURN * clamp(Math.abs(steer) / maxSteer, 0.45, 1)
    : 0;
  next.roll = damp(kart.roll, rollTarget, safeDt, 7);
  // Past the usual top speed the view keeps widening.
  const rush = clamp(pose.speed / ROAD_MAX_SPEED - 1, 0, 1);
  next.fovKick = damp(kart.fovKick, SPEED_FOV * fast + RUSH_FOV * rush, safeDt, 3);
  return { pose: { ...moved, roll: next.roll, pitch: 0 }, kart: next };
}
