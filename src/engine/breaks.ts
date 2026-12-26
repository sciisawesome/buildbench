import { roadHalfWidth } from './road';

/** Places where part of the road breaks away before the car gets there. */
export interface RoadBreak {
  from: number;
  to: number;
  /** What is left of the road, as distances to the right of the middle. */
  left: number;
  right: number;
}

const HALF = roadHalfWidth(68);
/** The cut runs across the road over this length, so the edge is a slant and not a step. */
const CUT = 46;

const goneRight = (from: number, length: number, keep = 10): RoadBreak => ({ from, to: from + length, left: -HALF, right: keep });
const goneLeft = (from: number, length: number, keep = 10): RoadBreak => ({ from, to: from + length, left: -keep, right: HALF });
const goneBoth = (from: number, length: number, keep = 62): RoadBreak => ({ from, to: from + length, left: -keep, right: keep });

/** One lap of them. The start stays whole, so there is time to find the wheel. */
export const ROAD_BREAKS: readonly RoadBreak[] = [
  goneRight(1150, 220, 20),
  goneLeft(1840, 220, 20),
  goneRight(2560, 220, 20),
  goneLeft(3260, 230),
  goneBoth(3940, 260),
  goneRight(4700, 230),
  goneLeft(5470, 240),
  goneRight(6250, 240),
  goneLeft(7030, 240),
  goneRight(7800, 240),
];

function slant(from: number, to: number, t: number): number {
  return from + (to - from) * Math.min(1, Math.max(0, t));
}

/** Where the road ends on each side at a distance along it. */
export function roadEdges(s: number): { left: number; right: number } {
  for (const gap of ROAD_BREAKS) {
    if (s < gap.from || s > gap.to) continue;
    const t = Math.min(s - gap.from, gap.to - s) / CUT;
    return { left: slant(-HALF, gap.left, t), right: slant(HALF, gap.right, t) };
  }
  return { left: -HALF, right: HALF };
}
