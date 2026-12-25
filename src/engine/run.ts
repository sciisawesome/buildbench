import { effectiveWheelbase, STEER_GAIN } from './bicycle';
import { yawScaleAt } from './kart';
import { clamp } from './math';
import { projectRoad, roadHalfWidth, roadPoint, TREAD_LIFT, type RoadPose } from './road';
import type { TuneGeom } from './stunt';

/** One run: the car drives itself down the road, the driver steers into the eggs, and one giant egg ends it. */

export interface RoadEgg {
  /** Distance along the road. */
  s: number;
  /** Distance to the right of the middle. */
  lateral: number;
}

/** The first one sits right in the way, so it shows what eggs are for before anyone steers. */
export const ROAD_EGGS: readonly RoadEgg[] = [
  { s: 470, lateral: 0 },
  { s: 720, lateral: -66 },
  { s: 960, lateral: 66 },
  { s: 1220, lateral: 66 },
  { s: 1480, lateral: -66 },
  { s: 1740, lateral: 0 },
  { s: 1990, lateral: 66 },
  { s: 2250, lateral: -66 },
  { s: 2510, lateral: -66 },
  { s: 2790, lateral: 0 },
  { s: 3040, lateral: -66 },
  { s: 3310, lateral: 66 },
  { s: 3570, lateral: 66 },
  { s: 3830, lateral: -66 },
  { s: 4090, lateral: 66 },
];

export const GIANT_S = 4540;
export const GIANT_RADIUS = 125;
export const GIANT_HEIGHT = 330;
const CAR_NOSE = 74;
const CAR_TAIL = 60;
/** Half the car and half an egg. */
const REACH = 45;

/** Seconds after the car hits the giant egg. */
export const SHELL_BURSTS_AT = 0.85;
export const PUNCHLINE_AT = 1.75;

/** The eggs the car touches now. */
export function eggsHit(pose: RoadPose, taken: ReadonlySet<number>): number[] {
  const car = projectRoad(pose.x, pose.z);
  return ROAD_EGGS.flatMap((egg, index) => {
    const ahead = egg.s - car.s;
    return !taken.has(index) && ahead < CAR_NOSE && ahead > -CAR_TAIL && Math.abs(egg.lateral - car.lateral) < REACH ? [index] : [];
  });
}

export function hitsGiant(pose: RoadPose): boolean {
  const { s } = projectRoad(pose.x, pose.z);
  return s > GIANT_S - GIANT_RADIUS - CAR_NOSE + 12 && s < GIANT_S;
}

/** After the bump the car bounces back a little and stops, facing the egg. */
export function bumpPose(from: RoadPose, seconds: number): RoadPose {
  const start = projectRoad(from.x, from.z);
  const eased = 1 - Math.exp(-5 * seconds);
  const back = 85 * eased;
  const road = roadPoint(start.s - back);
  const lateral = start.lateral * (1 - eased * 0.5);
  const straight = Math.atan2(road.tz, road.tx);
  const off = Math.atan2(Math.sin(from.yaw - straight), Math.cos(from.yaw - straight));
  return {
    ...from,
    x: road.x + road.nx * lateral,
    y: road.height + TREAD_LIFT,
    z: road.z + road.nz * lateral,
    yaw: straight + off * (1 - eased),
    travel: from.travel - back,
    speed: 0,
    vx: 0,
    vz: 0,
    roll: 0,
  };
}

/** How far off the road's own direction a full slide points the car, in radians. */
const LANE_ANGLE = 0.62;
/** How fast the car comes round to where it is pointed. */
const TURN_IN = 8;
/** The bends alone take most of the normal steering, so a run needs more. */
export const RUN_GRIP = 1.9;
/** Hands off, the car drifts back toward the middle, in radians for each millimetre. */
const HOMING = 0.0035;
/** Near the edge the car leans in, so it takes a moment of holding on to go over. */
const LAST_CHANCE = 0.12;

/**
 * Turns a slide of the thumb into steering. The car follows the bends by itself, and `axis` from -1 to 1 points it
 * left or right of the road, so letting go always straightens it out. Holding on still drives it off the edge.
 */
export function easySteer(pose: RoadPose, axis: number, tune: TuneGeom): number {
  const speed = Math.max(40, pose.speed);
  const near = projectRoad(pose.x, pose.z);
  const ahead = roadPoint(near.s + speed * 0.12);
  const bend = roadPoint(near.s + speed * 0.12 + 40);
  const along = Math.atan2(ahead.tz, ahead.tx);
  const curve = wrap(Math.atan2(bend.tz, bend.tx) - along) / 40;
  const edge = roadHalfWidth(tune.trackWidth) - tune.trackWidth / 2 - 12;
  const hand = clamp(axis, -1, 1);
  const rim = near.lateral * hand > 0 ? clamp((Math.abs(near.lateral) / edge - 0.5) / 0.5, 0, 1) : 0;
  const home = (1 - Math.abs(hand)) * clamp(near.lateral * HOMING, -0.2, 0.2);
  const aim = along + hand * LANE_ANGLE * (1 - rim * (1 - LAST_CHANCE)) - home;
  const turn = curve * speed + wrap(aim - pose.yaw) * TURN_IN;
  const road = Math.atan((turn * effectiveWheelbase(tune.wheelbase)) / (speed * yawScaleAt(speed) * RUN_GRIP));
  return clamp(((road * 180) / Math.PI) / STEER_GAIN, -tune.maxSteer, tune.maxSteer);
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
