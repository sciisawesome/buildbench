import { effectiveWheelbase, STEER_GAIN } from './bicycle';
import { yawScaleAt } from './kart';
import { clamp } from './math';
import { roadEdges } from './breaks';
import { pastEdge } from './fall';
import { projectRoad, ROAD_MAX_SPEED, roadPoint, TREAD_LIFT, type RoadPose } from './road';
import type { TuneGeom } from './stunt';

/** One run: the car drives itself down the road, the driver steers into the eggs, and one giant egg ends it. */

export interface RoadEgg {
  /** Distance along the road. */
  s: number;
  /** Distance to the right of the middle. */
  lateral: number;
}

/** The first one sits right in the way. The ones by a break stand on what is left of the road. */
export const ROAD_EGGS: readonly RoadEgg[] = [
  { s: 520, lateral: 0 },
  { s: 880, lateral: 60 },
  { s: 1260, lateral: -60 },
  { s: 1600, lateral: 0 },
  { s: 1950, lateral: 60 },
  { s: 2300, lateral: 30 },
  { s: 2670, lateral: -60 },
  { s: 3020, lateral: 0 },
  { s: 3375, lateral: 60 },
  { s: 4070, lateral: 0 },
  { s: 4400, lateral: 40 },
  { s: 4815, lateral: -60 },
  { s: 5590, lateral: 60 },
  { s: 6370, lateral: -60 },
  { s: 6560, lateral: 40 },
];

export const GIANT_S = 7080;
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

/** Top speed at the end of the run, as a share of the usual one. */
const RUSH = 2.2;

/** The run keeps getting faster, all the way to the giant egg. */
export function runTopSpeed(s: number): number {
  return ROAD_MAX_SPEED * (1 + (RUSH - 1) * clamp((s - 400) / (GIANT_S - 1000), 0, 1));
}

/** How far off the road's own direction a full slide points the car, in radians. */
const LANE_ANGLE = 0.5;
/** How fast the car comes round to where it is pointed. */
const TURN_IN = 8;
/** The bends alone take most of the normal steering, so a run needs more. */
export const RUN_GRIP = 2.4;
/** The most a full slide turns the car, in radians a second. A bend takes about a quarter of it. */
const HARDEST_TURN = 2.6;
/** A full slide always turns the car at least this much, so the thumb is never ignored. */
const LEAST_TURN = 0.35;
/** A thumb that only rests on the screen does not steer. */
const REST = 0.07;
/** This close to an edge the car starts to straighten, so it takes a moment of holding on to go over. */
const ROOM = 32;
const LAST_CHANCE = 0.12;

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
  const edges = roadEdges(near.s + speed * 0.08);
  const room = (side > 0 ? edges.right - near.lateral : near.lateral - edges.left) - tune.trackWidth / 2;
  const rim = 1 - clamp(room / ROOM, 0, 1);
  // Part of the slide goes into the bend itself. What is left moves the car across the road.
  const across = hand - clamp((curve * speed) / HARDEST_TURN, -0.6, 0.6);
  const aim = along + across * LANE_ANGLE * (across * side > 0 ? 1 - rim * (1 - LAST_CHANCE) : 1);
  const helped = (curve * speed + wrap(aim - pose.yaw) * TURN_IN) * side;
  const turn = clamp(helped, LEAST_TURN * slide * (1 - rim), HARDEST_TURN * slide);
  const road = Math.atan((turn * effectiveWheelbase(tune.wheelbase)) / (speed * yawScaleAt(speed) * RUN_GRIP));
  return clamp((side * road * 180) / Math.PI / STEER_GAIN, -tune.maxSteer, tune.maxSteer);
}

/** Seconds the raised rim keeps a wheel on the road before the car goes over. */
const RIM_HOLDS = 0.35;
/** A wheel further out than this has nothing to catch it. */
const RIM_REACH = 16;

/**
 * The raised rim catches a wheel that runs against it, so the car scrapes along and there is time to steer back.
 * `worn` is how long it has been leaning on the rim. Past `RIM_HOLDS` the rim gives up.
 */
export function leanOnRim(pose: RoadPose, worn: number, dt: number, tune: TuneGeom): { pose: RoadPose; worn: number; touching: boolean } {
  const near = projectRoad(pose.x, pose.z);
  const { side, past } = pastEdge(near.s, near.lateral);
  const over = past + tune.trackWidth / 2;
  if (over < 0) return { pose, worn: over < -6 ? Math.max(0, worn - dt) : worn, touching: false };
  if (worn >= RIM_HOLDS || over > RIM_REACH) return { pose, worn, touching: false };
  const road = roadPoint(near.s);
  const along = Math.atan2(road.tz, road.tx);
  const outward = wrap(pose.yaw - along) * side;
  const yaw = outward > 0 ? along + side * outward * Math.exp(-14 * dt) : pose.yaw;
  return {
    pose: { ...pose, x: near.x + near.nx * (near.lateral - side * over), z: near.z + near.nz * (near.lateral - side * over), yaw },
    worn: worn + dt,
    touching: true,
  };
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
