import { effectiveWheelbase, STEER_GAIN } from './bicycle';
import { yawScaleAt } from './kart';
import { clamp } from './math';
import { ROAD_BREAKS } from './breaks';
import { projectRoad, ROAD_MAX_SPEED, roadLength, roadPoint, TREAD_LIFT, type RoadPose } from './road';
import type { TuneGeom } from './stunt';

/**
 * One run: the car goes by itself, faster with every egg, round and round until the driver has hit fifty of them.
 * Then one giant egg stands in the way.
 */
export const EGG_GOAL = 50;

export interface RoadEgg {
  /** Distance along the road. */
  s: number;
  /** Distance to the right of the middle. */
  lateral: number;
}

/** Two along every break, on what is left of the road, and one between to lead the way over. */
export const ROAD_EGGS: readonly RoadEgg[] = [
  ...ROAD_BREAKS.flatMap((gap) => {
    const lateral = (gap.left + gap.right) / 2;
    const middle = (gap.from + gap.to) / 2;
    return [-90, 90].map((step) => ({ s: middle + step, lateral }));
  }),
  ...ROAD_BREAKS.slice(0, -1).map((gap, index) => {
    const next = ROAD_BREAKS[index + 1]!;
    return { s: (gap.to + next.from) / 2, lateral: (gap.left + gap.right + next.left + next.right) / 4 };
  }),
  { s: 420, lateral: 0 },
  { s: 600, lateral: 0 },
  { s: 780, lateral: -20 },
  { s: 960, lateral: -46 },
].sort((a, b) => a.s - b.s);

/** How far `to` is ahead of `from` on the loop. */
export function ahead(from: number, to: number): number {
  const lap = roadLength();
  return (((to - from) % lap) + lap) % lap;
}

/** What the car has passed comes back once it is well out of sight behind, or when a new start puts it ahead again. */
export function comesBack(carS: number, s: number): boolean {
  const behind = ahead(s, carS);
  return behind > 1500 && behind < roadLength() - 200;
}

/** The next place with enough whole road for the giant egg, far enough on to see it coming. */
export function giantSpot(carS: number): number {
  for (let far = 1000; far < roadLength(); far += 20) {
    const s = ahead(0, carS + far);
    const clear = ROAD_BREAKS.every((gap) => s + 140 < gap.from || s - 300 > gap.to);
    if (clear && s > 500 && s < roadLength() - 300) return s;
  }
  return 700;
}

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

export function hitsGiant(pose: RoadPose, giantS: number): boolean {
  const { s } = projectRoad(pose.x, pose.z);
  return s > giantS - GIANT_RADIUS - CAR_NOSE + 12 && s < giantS;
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

/** Top speed with no eggs and with every egg, as shares of the usual one. */
const START_PACE = 1.12;
const RUSH = 2.15;

/** Every egg makes the car a little faster. */
export function runTopSpeed(eggs: number): number {
  return ROAD_MAX_SPEED * (START_PACE + (RUSH - START_PACE) * clamp(eggs / EGG_GOAL, 0, 1));
}

/** How far off the road's own direction a full slide points the car, in radians. */
const LANE_ANGLE = 0.3;
/** How fast the car comes round to where it is pointed. */
const TURN_IN = 8;
/** The bends alone take most of the normal steering, so a run needs more. */
export const RUN_GRIP = 2.4;
/** The most a full slide turns the car, in radians a second. A bend takes about a quarter of it. */
const HARDEST_TURN = 3;
/** A full slide always turns the car at least this much, so the thumb is never ignored. */
const LEAST_TURN = 0.35;
/** A thumb that only rests on the screen does not steer. */
const REST = 0.07;

/**
 * Turns a slide of the thumb into steering. The car only ever turns the way the thumb goes, and goes straight on
 * without one. The help is in how much it turns: enough to hold a bend, and not so much that it spins off the road.
 */
export function easySteer(pose: RoadPose, axis: number, tune: TuneGeom): number {
  const hand = clamp(axis, -1, 1);
  const slide = Math.abs(hand);
  if (slide < REST) return 0;
  const side = Math.sign(hand);
  const speed = Math.max(40, pose.speed);
  const near = projectRoad(pose.x, pose.z);
  const ahead = roadPoint(near.s + speed * 0.12);
  const bend = roadPoint(near.s + speed * 0.12 + 40);
  const along = Math.atan2(ahead.tz, ahead.tx);
  const curve = wrap(Math.atan2(bend.tz, bend.tx) - along) / 40;
  // Part of the slide goes into the bend itself. What is left moves the car across the road.
  const across = hand - clamp((curve * speed) / HARDEST_TURN, -0.6, 0.6);
  const aim = along + across * LANE_ANGLE;
  const helped = (curve * speed + wrap(aim - pose.yaw) * TURN_IN) * side;
  const turn = clamp(helped, LEAST_TURN * slide, HARDEST_TURN * slide);
  const road = Math.atan((turn * effectiveWheelbase(tune.wheelbase)) / (speed * yawScaleAt(speed) * RUN_GRIP));
  return clamp((side * road * 180) / Math.PI / STEER_GAIN, -tune.maxSteer, tune.maxSteer);
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
