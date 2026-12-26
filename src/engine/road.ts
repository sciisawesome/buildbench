import { bicycleYawRate } from './bicycle';
import { headingFromYaw } from './drive-heading';
import { frontX, halfTrack, rearX } from './layout';
import { clamp } from './math';
import type { ParamValues } from '../framework/types';
import type { TuneGeom } from './stunt';

export const TREAD_LIFT = 0.2;
/** The car is built at 0 and rolls up to the start line, which is where the driver takes over. */
export const START_LINE_S = 150;
const LEVEL_MM = 320;
/** Drive-loop speed is stored in model units; the HUD shows units / 32 as m/s. */
export const ROAD_SPEED_MPS = 32;
export const ROAD_ACCEL = 248;
export const ROAD_BRAKE = 560;
export const ROAD_COAST = 0.72;
/** 10 m/s in the readout. */
export const ROAD_MAX_SPEED = 10 * ROAD_SPEED_MPS;
/** Share of the pull that is gone at top speed, so the last stretch builds instead of stopping dead at the limit. */
const ROAD_ACCEL_FADE = 0.6;
export const ROAD_MAX_REVERSE = 24;
export const ROAD_MAX_SPEED_LEGACY = 86;

const CORNER_R = 720;
const LONG_STRAIGHT = 1500;
const SHORT_STRAIGHT = 480;
const S_AMPLITUDE = 80;

export interface RoadSample {
  s: number;
  x: number;
  z: number;
  height: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
}

export interface RoadProjection {
  s: number;
  x: number;
  z: number;
  height: number;
  lateral: number;
  tangent: number;
  nx: number;
  nz: number;
}

export interface WheelPlants {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface RoadPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  travel: number;
  speed: number;
  vy: number;
  vx: number;
  vz: number;
  plants: WheelPlants;
}

let cached: RoadSample[] | null = null;

function sOffset(u: number): { y: number; dy: number } {
  const s1 = Math.sin(2 * Math.PI * u);
  const c1 = Math.cos(2 * Math.PI * u);
  const s2 = Math.sin(Math.PI * u);
  const c2 = Math.cos(Math.PI * u);
  const y = s1 * s2 * s2;
  const dy = 2 * Math.PI * c1 * s2 * s2 + s1 * 2 * s2 * c2 * Math.PI;
  return { y, dy };
}

function pushArc(
  raw: Array<{ x: number; z: number; tx: number; tz: number }>,
  cx: number,
  cz: number,
  radius: number,
  a0: number,
  a1: number,
): void {
  const sweep = a1 - a0;
  const steps = Math.max(8, Math.ceil((Math.abs(sweep) * radius) / 14));
  for (let i = 0; i < steps; i += 1) {
    const a = a0 + (sweep * i) / steps;
    raw.push({
      x: cx + radius * Math.cos(a),
      z: cz + radius * Math.sin(a),
      tx: -Math.sin(a),
      tz: Math.cos(a),
    });
  }
}

/** The road is level where the car is built, so the bench floor runs straight into it. Hills come later. */
export function roadHeight(distance: number, total: number): number {
  const fromBench = Math.min(distance, total - distance);
  const t = Math.min(1, Math.max(0, (fromBench - LEVEL_MM) / LEVEL_MM));
  const hills = t * t * (3 - 2 * t);
  return hills * (5.4 * Math.sin((2 * Math.PI * distance) / 460) + 3.1 * Math.sin((2 * Math.PI * distance) / 1480));
}

export function roadHalfWidth(trackWidth: number): number {
  return Math.max(96, trackWidth * 1.6);
}

export function roadSamples(): readonly RoadSample[] {
  if (cached) return cached;
  const R = CORNER_R;
  const long = LONG_STRAIGHT;
  const short = SHORT_STRAIGHT;
  const top = 2 * R + short;
  const raw: Array<{ x: number; z: number; tx: number; tz: number }> = [];
  const lineSteps = Math.ceil(long / 14);
  for (let i = 0; i < lineSteps; i += 1) {
    const u = i / lineSteps;
    raw.push({ x: long * u, z: 0, tx: 1, tz: 0 });
  }
  pushArc(raw, long, R, R, -Math.PI / 2, 0);
  const sideSteps = Math.ceil(short / 14);
  for (let i = 0; i < sideSteps; i += 1) {
    const u = i / sideSteps;
    raw.push({ x: long + R, z: R + short * u, tx: 0, tz: 1 });
  }
  pushArc(raw, long, R + short, R, 0, Math.PI / 2);
  const sSteps = Math.ceil(long / 10);
  for (let i = 0; i < sSteps; i += 1) {
    const u = i / sSteps;
    const bend = sOffset(u);
    const dz = S_AMPLITUDE * bend.dy / long;
    const tx = -1;
    const tz = dz;
    const len = Math.hypot(tx, tz) || 1;
    raw.push({
      x: long * (1 - u),
      z: top + S_AMPLITUDE * bend.y,
      tx: tx / len,
      tz: tz / len,
    });
  }
  pushArc(raw, 0, R + short, R, Math.PI / 2, Math.PI);
  for (let i = 0; i < sideSteps; i += 1) {
    const u = i / sideSteps;
    raw.push({ x: -R, z: R + short * (1 - u), tx: 0, tz: -1 });
  }
  pushArc(raw, 0, R, R, Math.PI, (3 * Math.PI) / 2);
  const samples: RoadSample[] = [];
  let s = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const curr = raw[i]!;
    const next = raw[(i + 1) % raw.length]!;
    const dx = next.x - curr.x;
    const dz = next.z - curr.z;
    const len = Math.hypot(dx, dz) || 1;
    samples.push({
      s,
      x: curr.x,
      z: curr.z,
      height: 0,
      tx: curr.tx,
      tz: curr.tz,
      nx: -curr.tz,
      nz: curr.tx,
    });
    s += len;
  }
  const total = s;
  for (const sample of samples) sample.height = roadHeight(sample.s, total);
  samples.push({ ...samples[0]!, s: total, height: roadHeight(0, total) });
  cached = samples;
  return samples;
}

/** Quads for every station pair, including the closing station that repeats sample 0. */
export function closedRibbonIndices(stationCount: number): number[] {
  const indices: number[] = [];
  for (let index = 0; index < stationCount - 1; index += 1) {
    const a = index * 4;
    const b = (index + 1) * 4;
    indices.push(a, a + 2, b, a + 2, b + 2, b);
    indices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }
  return indices;
}

/** Edge quads for both curbs, including the segment that returns to the spawn sample. */
export function closedCurbIndices(stationCount: number): number[] {
  const indices: number[] = [];
  for (let index = 0; index < stationCount - 1; index += 1) {
    const base = index * 4;
    const next = (index + 1) * 4;
    indices.push(base, next, base + 1, base + 1, next, next + 1);
    indices.push(base + 2, base + 3, next + 2, base + 3, next + 3, next + 2);
  }
  return indices;
}

export function roadLoopSeam(): { positionGap: number; heightGap: number; tangentGap: number; stations: number } {
  const samples = roadSamples();
  const first = samples[0];
  const end = samples[samples.length - 1];
  if (!first || !end) return { positionGap: Number.POSITIVE_INFINITY, heightGap: Number.POSITIVE_INFINITY, tangentGap: Number.POSITIVE_INFINITY, stations: 0 };
  return {
    positionGap: Math.hypot(end.x - first.x, end.z - first.z),
    heightGap: Math.abs(end.height - first.height),
    tangentGap: Math.hypot(end.tx - first.tx, end.tz - first.tz),
    stations: samples.length,
  };
}

export function roadLength(): number {
  const samples = roadSamples();
  return samples[samples.length - 1]?.s ?? 0;
}

export function projectRoad(x: number, z: number): RoadProjection {
  const samples = roadSamples();
  let bestDist = Number.POSITIVE_INFINITY;
  let best: RoadProjection = {
    s: 0,
    x: samples[0]?.x ?? 0,
    z: samples[0]?.z ?? 0,
    height: samples[0]?.height ?? 0,
    lateral: 0,
    tangent: 0,
    nx: 1,
    nz: 0,
  };
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) continue;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1);
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < bestDist) {
      bestDist = dist;
      const nx = a.nx + (b.nx - a.nx) * t;
      const nz = a.nz + (b.nz - a.nz) * t;
      const nlen = Math.hypot(nx, nz) || 1;
      const lateral = (x - px) * (nx / nlen) + (z - pz) * (nz / nlen);
      const tx = a.tx + (b.tx - a.tx) * t;
      const tz = a.tz + (b.tz - a.tz) * t;
      best = {
        s: a.s + (b.s - a.s) * t,
        x: px,
        z: pz,
        height: a.height + (b.height - a.height) * t,
        lateral,
        tangent: Math.atan2(tz, tx),
        nx: nx / nlen,
        nz: nz / nlen,
      };
    }
  }
  return best;
}

function lerpAngle(from: number, to: number, t: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * t;
}

function worldWheel(x: number, z: number, yaw: number, lx: number, lz: number): { x: number; z: number } {
  const theta = -yaw;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  return {
    x: x + lx * cos + lz * sin,
    z: z - lx * sin + lz * cos,
  };
}

export function wheelPlants(
  x: number,
  z: number,
  yaw: number,
  tune: TuneGeom,
  centerHeight: number,
): WheelPlants {
  const params = tune as unknown as ParamValues;
  const fx = frontX(params);
  const rx = rearX(params);
  const ht = halfTrack(params);
  const plant = (lx: number, lz: number) => {
    const world = worldWheel(x, z, yaw, lx, lz);
    return projectRoad(world.x, world.z).height - centerHeight;
  };
  return {
    fl: plant(fx, -ht),
    fr: plant(fx, ht),
    rl: plant(rx, -ht),
    rr: plant(rx, ht),
  };
}

export function roadSpawn(tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 }): RoadPose {
  const origin = projectRoad(0, 0);
  const plants = wheelPlants(origin.x, origin.z, origin.tangent, tune, origin.height);
  return {
    x: origin.x,
    y: origin.height + TREAD_LIFT,
    z: origin.z,
    yaw: origin.tangent,
    pitch: 0,
    roll: 0,
    travel: 0,
    speed: 0,
    vy: 0,
    vx: 0,
    vz: 0,
    plants,
  };
}

/** How close to top speed the car is, from 0 to 1. */
export function speedShare(speed: number): number {
  return clamp(Math.abs(speed) / ROAD_MAX_SPEED, 0, 1);
}

export interface RoadHandling {
  yawScale?: number;
  speedScale?: number;
  curbBlend?: number;
  /** How fast the car can go, when that is not the usual top speed. */
  topSpeed?: number;
  /** Lets the car leave the road. Without it, the edges hold the car in. */
  open?: boolean;
}

export function stepRoadPose(
  pose: RoadPose,
  dt: number,
  throttle: number,
  steerDeg: number,
  tune: TuneGeom,
  handling: RoadHandling = {},
): RoadPose {
  const safeDt = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
  const yawScale = Number.isFinite(handling.yawScale) ? handling.yawScale ?? 1 : 1;
  const speedScale = Number.isFinite(handling.speedScale) ? handling.speedScale ?? 1 : 1;
  const curbBlend = Number.isFinite(handling.curbBlend) ? handling.curbBlend ?? 0.22 : 0.22;
  const top = handling.topSpeed ?? ROAD_MAX_SPEED;
  let speed = Number.isFinite(pose.speed) ? pose.speed : 0;
  if (throttle > 0) speed += throttle * ROAD_ACCEL * (1 - ROAD_ACCEL_FADE * clamp(Math.abs(speed) / top, 0, 1) ** 2) * safeDt;
  else if (throttle < 0) speed += throttle * ROAD_BRAKE * safeDt;
  else speed *= Math.exp(-ROAD_COAST * safeDt);
  speed = clamp(speed, -ROAD_MAX_REVERSE, top);
  const driveSpeed = speed * speedScale;
  const yawRate = bicycleYawRate(driveSpeed, steerDeg, tune.wheelbase) * yawScale;
  let yaw = pose.yaw + yawRate * safeDt;
  const heading = headingFromYaw(yaw);
  let x = pose.x + heading.x * driveSpeed * safeDt;
  let z = pose.z + heading.z * driveSpeed * safeDt;
  let near = projectRoad(x, z);
  const limit = roadHalfWidth(tune.trackWidth) - tune.trackWidth / 2 - 10;
  if (!handling.open && Math.abs(near.lateral) > limit) {
    const clamped = Math.sign(near.lateral || 1) * limit;
    x = near.x + near.nx * clamped;
    z = near.z + near.nz * clamped;
    yaw = lerpAngle(yaw, near.tangent, curbBlend);
    near = projectRoad(x, z);
  }
  const plants = wheelPlants(x, z, yaw, tune, near.height);
  return {
    x,
    y: near.height + TREAD_LIFT,
    z,
    yaw,
    pitch: 0,
    roll: 0,
    travel: pose.travel + driveSpeed * safeDt,
    speed: driveSpeed,
    vy: 0,
    vx: heading.x * driveSpeed,
    vz: heading.z * driveSpeed,
    plants,
  };
}

/** Mid-straight, wide-sweeper entry, and the exit of the S-bend. */
export function boostStripSamples(): readonly RoadSample[] {
  const samples = roadSamples();
  const meta: Array<{ radius: number; sign: number }> = [];
  for (let i = 0; i < samples.length; i += 1) {
    if (i === 0 || i >= samples.length - 1) {
      meta.push({ radius: 1e9, sign: 0 });
      continue;
    }
    const prev = samples[i - 1]!;
    const curr = samples[i]!;
    const ds = Math.max(0.001, curr.s - prev.s);
    let dHeading = Math.atan2(curr.tz, curr.tx) - Math.atan2(prev.tz, prev.tx);
    while (dHeading > Math.PI) dHeading -= Math.PI * 2;
    while (dHeading < -Math.PI) dHeading += Math.PI * 2;
    meta.push({ radius: ds / Math.max(1e-5, Math.abs(dHeading)), sign: Math.sign(dHeading) });
  }

  let runStart = 1;
  let runLen = 0;
  let foundStraight = false;
  let straight = { start: 1, end: Math.min(12, samples.length - 2) };
  for (let i = 1; i < samples.length - 1; i += 1) {
    const ds = Math.max(0, samples[i]!.s - samples[i - 1]!.s);
    if ((meta[i]?.radius ?? 0) > 900) {
      if (runLen <= 0) runStart = i;
      runLen += ds;
    } else if (runLen > 500) {
      straight = { start: runStart, end: i - 1 };
      foundStraight = true;
      break;
    } else {
      runLen = 0;
    }
  }
  if (!foundStraight && runLen > 500) straight = { start: runStart, end: samples.length - 2 };

  const midS = (samples[straight.start]!.s + samples[straight.end]!.s) / 2;
  let mid = samples[straight.start]!;
  for (let i = straight.start; i <= straight.end; i += 1) {
    const sample = samples[i];
    if (sample && Math.abs(sample.s - midS) < Math.abs(mid.s - midS)) mid = sample;
  }

  let sweeper = samples[Math.min(straight.end + 1, samples.length - 2)]!;
  for (let i = straight.end; i < samples.length - 1; i += 1) {
    if ((meta[i]?.radius ?? 1e9) < 650) {
      sweeper = samples[i]!;
      break;
    }
  }

  const changes: number[] = [];
  let last = 0;
  for (let i = straight.end; i < samples.length - 1; i += 1) {
    const sign = meta[i]?.sign ?? 0;
    if (sign !== 0 && last !== 0 && sign !== last) changes.push(i);
    if (sign !== 0) last = sign;
  }
  let clusterEnd = changes[0] ?? straight.end;
  for (let n = 1; n < changes.length; n += 1) {
    const prev = samples[changes[n - 1]!]!;
    const curr = samples[changes[n]!]!;
    if (curr.s - prev.s < 900) clusterEnd = changes[n]!;
    else break;
  }
  let exitIndex = Math.min(clusterEnd + 1, samples.length - 2);
  for (let k = clusterEnd; k < samples.length - 1; k += 1) {
    if ((meta[k]?.radius ?? 1e9) < 650) {
      exitIndex = k;
      break;
    }
  }
  return [mid, sweeper, samples[exitIndex]!];
}

export function roadShapeReport(): { length: number; straight: number; minRadius: number; signChanges: number } {
  const samples = roadSamples();
  let straight = 0;
  let run = 0;
  let minRadius = Number.POSITIVE_INFINITY;
  let sign = 0;
  let signChanges = 0;
  for (let i = 1; i < samples.length - 1; i += 1) {
    const prev = samples[i - 1]!;
    const curr = samples[i]!;
    const ds = Math.max(0.001, curr.s - prev.s);
    let dHeading = Math.atan2(curr.tz, curr.tx) - Math.atan2(prev.tz, prev.tx);
    while (dHeading > Math.PI) dHeading -= Math.PI * 2;
    while (dHeading < -Math.PI) dHeading += Math.PI * 2;
    const radius = ds / Math.max(1e-5, Math.abs(dHeading));
    if (radius < minRadius) minRadius = radius;
    if (radius > 900) run += ds;
    else {
      straight = Math.max(straight, run);
      run = 0;
    }
    const nextSign = Math.sign(dHeading);
    if (nextSign !== 0 && sign !== 0 && nextSign !== sign) signChanges += 1;
    if (nextSign !== 0) sign = nextSign;
  }
  straight = Math.max(straight, run);
  return { length: roadLength(), straight, minRadius, signChanges };
}

/** The road at a distance along the loop. Any distance works, before the start or past the end. */
export function roadPoint(distance: number): RoadSample {
  const samples = roadSamples();
  const total = roadLength();
  const s = ((distance % total) + total) % total;
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (samples[middle]!.s <= s) low = middle;
    else high = middle;
  }
  const a = samples[low]!;
  const b = samples[high]!;
  const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
  const mix = (from: number, to: number) => from + (to - from) * t;
  const tx = mix(a.tx, b.tx);
  const tz = mix(a.tz, b.tz);
  const len = Math.hypot(tx, tz) || 1;
  return {
    s,
    x: mix(a.x, b.x),
    z: mix(a.z, b.z),
    height: mix(a.height, b.height),
    tx: tx / len,
    tz: tz / len,
    nx: -tz / len,
    nz: tx / len,
  };
}
