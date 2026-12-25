import { projectRoad, roadHalfWidth, type RoadPose } from './road';

/** Width of the rounded rim outside the driving surface. */
export const ROAD_RIM = 11;
/** The car goes over once the outer tires are this far past the rim. */
const OVERHANG = 14;
/** How far from the middle of the road the car hangs, beyond the road's half width. */
const CLEAR = 92;
const GLIDE_SECONDS = 0.5;
/** The car hangs whole for a beat before the first part lets go. */
const FIRST_DROP_AT = 0.6;
const DROP_SPREAD = 0.42;
/** The steering wheel stays up on its own for a beat, then drops too. */
const LAST_DROP_AT = 1.38;
const GRAVITY = 2100;
export const FALL_SECONDS = 1.85;

export const REBUILD_SECONDS = 1.45;
/** Each part takes this long to drop into place. */
const PART_SECONDS = 0.42;
/** The camera gets most of the way to the start line before the first part arrives. */
const FIRST_PART_AT = 0.52;

/**
 * A trip off the edge: the car sails out over nothing, hangs there, and falls to bits one part at a time.
 * Then it builds itself again at the start line.
 */
export interface Fall {
  phase: 'falling' | 'rebuilding' | 'done';
  time: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  /** Where the car hangs. */
  hang: { x: number; z: number };
  from: { x: number; z: number; roll: number };
  /** The way the car was going along the road, for the camera. */
  along: { x: number; z: number };
}

export function isOverEdge(lateral: number, trackWidth: number): boolean {
  return Math.abs(lateral) + trackWidth / 2 > roadHalfWidth(trackWidth) + ROAD_RIM + OVERHANG;
}

export function startFall(pose: RoadPose, trackWidth: number): Fall {
  const near = projectRoad(pose.x, pose.z);
  const side = Math.sign(near.lateral) || 1;
  const out = (roadHalfWidth(trackWidth) + CLEAR - Math.abs(near.lateral)) * side;
  const tx = Math.cos(near.tangent);
  const tz = Math.sin(near.tangent);
  const carry = Math.max(-60, Math.min(60, (pose.vx * tx + pose.vz * tz) * 0.25));
  const way = Math.cos(pose.yaw - near.tangent) >= 0 ? 1 : -1;
  return {
    phase: 'falling',
    time: 0,
    x: pose.x,
    y: pose.y,
    z: pose.z,
    yaw: pose.yaw,
    roll: pose.roll,
    hang: { x: pose.x + near.nx * out + tx * carry, z: pose.z + near.nz * out + tz * carry },
    from: { x: pose.x, z: pose.z, roll: pose.roll },
    along: { x: tx * way, z: tz * way },
  };
}

export function stepFall(fall: Fall, dt: number, start: RoadPose): Fall {
  if (fall.phase === 'done') return fall;
  const time = fall.time + dt;
  if (fall.phase === 'rebuilding') return { ...fall, time, phase: time >= REBUILD_SECONDS ? 'done' : 'rebuilding' };
  if (time >= FALL_SECONDS) {
    return { ...fall, phase: 'rebuilding', time: 0, x: start.x, y: start.y, z: start.z, yaw: start.yaw, roll: 0 };
  }
  const left = (1 - Math.min(1, time / GLIDE_SECONDS)) ** 2;
  return {
    ...fall,
    time,
    x: fall.hang.x + (fall.from.x - fall.hang.x) * left,
    z: fall.hang.z + (fall.from.z - fall.hang.z) * left,
    roll: fall.from.roll * left,
  };
}

/** How long one part has been falling, and how far. `order` runs from 0 for the first part built to 1 for the last. */
export function partDrop(fall: Fall, order: number, lastToGo: boolean): { seconds: number; mm: number } {
  if (fall.phase !== 'falling') return { seconds: 0, mm: 0 };
  // The build runs backwards: what went on last comes off first.
  const from = lastToGo ? LAST_DROP_AT : FIRST_DROP_AT + (1 - order) * DROP_SPREAD;
  const seconds = Math.max(0, fall.time - from);
  return { seconds, mm: (GRAVITY * seconds * seconds) / 2 };
}

/** How far one part has dropped back into place, from 0 to 1. `order` is the same as for `partDrop`. */
export function partSeated(fall: Fall, order: number): number {
  if (fall.phase !== 'rebuilding') return 1;
  const from = FIRST_PART_AT + order * (REBUILD_SECONDS - FIRST_PART_AT - PART_SECONDS);
  return Math.min(1, Math.max(0, (fall.time - from) / PART_SECONDS));
}
