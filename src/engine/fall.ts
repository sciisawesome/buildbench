import { roadEdges } from './breaks';
import { projectRoad, type RoadPose } from './road';

/** The road is this much wider than the part meant for driving. It is flat right to the edge. */
export const ROAD_RIM = 11;
/** The car goes over once the outer tires are this far past the edge. */
const OVERHANG = 10;
const GRAVITY = 1500;
/** Height of the car's middle above its tires. */
export const CAR_MIDDLE = 26;
/** Resistance to tipping, as a radius squared. */
const TIP_INERTIA = 52 * 52;
/** Even a crawl over the edge keeps going. */
const LEAST_PUSH = 110;
/** The car leaves the edge once it has tipped this far, or its middle is this far out. */
const LET_GO_ANGLE = 1.05;
const LET_GO_OUT = 46;
export const FALL_SECONDS = 1.4;

export const REBUILD_SECONDS = 1.15;
/** Each part takes this long to drop into place. */
const PART_SECONDS = 0.36;
/** The camera gets most of the way to the start line before the first part arrives. */
const FIRST_PART_AT = 0.4;

/**
 * A trip off the edge, like a car going over a cliff: it tips over the rim, lets go, and tumbles down into the white,
 * coming apart on the way. Then it builds itself again at the start line.
 */
export interface Fall {
  phase: 'tipping' | 'falling' | 'rebuilding' | 'done';
  /** Seconds since the car went over, or since the rebuild began. */
  time: number;
  /** Seconds since the car left the edge. */
  loose: number;
  /** The point under the car's tires, as in RoadPose. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  /** How far the car has tipped outward, about the edge of the road. */
  tip: number;
  tipRate: number;
  /** A slow turn about the upright axis, so the tumble is never quite straight. */
  twist: number;
  /** The car's middle, and how fast it moves. */
  middle: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  /** The point on the rim the car went over, the way out from the road, and the way it was driving. */
  rim: { x: number; y: number; z: number };
  out: { x: number; z: number };
  along: { x: number; z: number };
  /** How far the car's middle has slid past the rim, and how fast. */
  past: number;
  slide: number;
  /** Speed along the edge. */
  carry: number;
}

/** The side of the road the car is nearer to going over, and how far its middle is past the edge there. */
export function pastEdge(s: number, lateral: number): { side: 1 | -1; past: number } {
  const { left, right } = roadEdges(s);
  return lateral - right > left - lateral ? { side: 1, past: lateral - right } : { side: -1, past: left - lateral };
}

export function isOverEdge(lateral: number, trackWidth: number, s = 0): boolean {
  return pastEdge(s, lateral).past + trackWidth / 2 > ROAD_RIM + OVERHANG;
}

export function startFall(pose: RoadPose): Fall {
  const near = projectRoad(pose.x, pose.z);
  const edge = pastEdge(near.s, near.lateral);
  const side = edge.side;
  const tx = Math.cos(near.tangent);
  const tz = Math.sin(near.tangent);
  const speedAlong = pose.vx * tx + pose.vz * tz;
  const way = Math.cos(pose.yaw - near.tangent) >= 0 ? 1 : -1;
  const out = { x: near.nx * side, z: near.nz * side };
  const past = edge.past - ROAD_RIM;
  return {
    phase: 'tipping',
    time: 0,
    loose: 0,
    x: pose.x,
    y: pose.y,
    z: pose.z,
    yaw: pose.yaw,
    roll: pose.roll,
    tip: 0,
    tipRate: 0,
    twist: 0,
    middle: { x: pose.x, y: pose.y + CAR_MIDDLE, z: pose.z },
    velocity: { x: 0, y: 0, z: 0 },
    rim: { x: pose.x - out.x * past, y: pose.y, z: pose.z - out.z * past },
    out,
    along: { x: tx * way, z: tz * way },
    past,
    slide: Math.max(LEAST_PUSH, pose.vx * out.x + pose.vz * out.z),
    carry: speedAlong * way,
  };
}

export function stepFall(fall: Fall, dt: number, start: RoadPose): Fall {
  if (fall.phase === 'done') return fall;
  const time = fall.time + dt;
  if (fall.phase === 'rebuilding') return { ...fall, time, phase: time >= REBUILD_SECONDS ? 'done' : 'rebuilding' };
  if (time >= FALL_SECONDS) {
    return { ...fall, phase: 'rebuilding', time: 0, x: start.x, y: start.y, z: start.z, yaw: start.yaw, roll: 0, tip: 0, twist: 0 };
  }
  return fall.phase === 'tipping' ? tipOver({ ...fall, time }, dt) : drop({ ...fall, time }, dt);
}

/** The road still holds the car up at the rim, so its weight turns it over the edge while it slides out. */
function tipOver(fall: Fall, dt: number): Fall {
  const { out, along } = fall;
  const sin = Math.sin(fall.tip);
  const cos = Math.cos(fall.tip);
  // The outer wheels have nothing under them, so the car starts to lean a little before its middle is past the rim.
  const lever = Math.max(0, (fall.past + 16) * cos + CAR_MIDDLE * sin);
  const tipRate = fall.tipRate + ((GRAVITY * lever) / TIP_INERTIA) * dt;
  const tip = fall.tip + tipRate * dt;
  const slide = fall.slide + GRAVITY * sin * 0.7 * dt;
  const past = fall.past + slide * dt;
  // Tires scrub sideways over the rim.
  const carry = fall.carry * Math.exp(-2.2 * dt);
  const rim = { x: fall.rim.x + along.x * carry * dt, y: fall.rim.y, z: fall.rim.z + along.z * carry * dt };
  const reach = past * Math.cos(tip) + CAR_MIDDLE * Math.sin(tip);
  const middle = {
    x: rim.x + out.x * reach,
    y: rim.y + CAR_MIDDLE * Math.cos(tip) - past * Math.sin(tip),
    z: rim.z + out.z * reach,
  };
  const velocity = {
    x: (middle.x - fall.middle.x) / dt,
    y: (middle.y - fall.middle.y) / dt,
    z: (middle.z - fall.middle.z) / dt,
  };
  const gone = tip > LET_GO_ANGLE || past > LET_GO_OUT;
  return place({ ...fall, phase: gone ? 'falling' : 'tipping', tip, tipRate, slide, past, carry, rim, middle, velocity });
}

/** Nothing holds the car now: it keeps the speed and the turn it left with, and gravity does the rest. */
function drop(fall: Fall, dt: number): Fall {
  const vy = fall.velocity.y - GRAVITY * dt;
  return place({
    ...fall,
    loose: fall.loose + dt,
    tip: fall.tip + fall.tipRate * dt,
    twist: fall.twist + 0.9 * dt,
    middle: {
      x: fall.middle.x + fall.velocity.x * dt,
      y: fall.middle.y + ((fall.velocity.y + vy) / 2) * dt,
      z: fall.middle.z + fall.velocity.z * dt,
    },
    velocity: { ...fall.velocity, y: vy },
  });
}

/** The tires' point follows from the car's middle and how far it has tipped. */
function place(fall: Fall): Fall {
  const reach = CAR_MIDDLE * Math.sin(fall.tip);
  return {
    ...fall,
    x: fall.middle.x - fall.out.x * reach,
    y: fall.middle.y - CAR_MIDDLE * Math.cos(fall.tip),
    z: fall.middle.z - fall.out.z * reach,
  };
}

/** Whether a part has shaken loose. `order` runs from 0 for the first part built to 1 for the last, which goes first. */
export function partLoose(fall: Fall, order: number): boolean {
  return fall.phase === 'falling' && fall.loose > 0.1 + (1 - order) * 0.6;
}

/** How far one part has dropped back into place, from 0 to 1. `order` is the same as for `partLoose`. */
export function partSeated(fall: Fall, order: number): number {
  if (fall.phase !== 'rebuilding') return 1;
  const from = FIRST_PART_AT + order * (REBUILD_SECONDS - FIRST_PART_AT - PART_SECONDS);
  return Math.min(1, Math.max(0, (fall.time - from) / PART_SECONDS));
}
