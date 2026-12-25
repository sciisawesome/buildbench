import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createKart, stepKart } from './kart';
import { projectRoad, roadSpawn, type RoadPose } from './road';
import { bumpPose, easySteer, eggsHit, GIANT_S, hitsGiant, ROAD_EGGS, RUN_GRIP } from './run';
import type { TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

interface Result {
  eggs: number;
  end: 'giant' | 'edge' | 'time';
  seconds: number;
  widest: number;
  pose: RoadPose;
}

function drive(thumb: (pose: RoadPose, taken: ReadonlySet<number>, seconds: number) => number): Result {
  let pose: RoadPose = { ...roadSpawn(tune), speed: 95 };
  let kart = createKart(0);
  const taken = new Set<number>();
  let widest = 0;
  let seconds = 0;
  for (; seconds < 40; seconds += 1 / 60) {
    const steerDeg = easySteer(pose, thumb(pose, taken, seconds), tune);
    ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg, maxSteer: 30, grip: RUN_GRIP }, tune));
    widest = Math.max(widest, Math.abs(projectRoad(pose.x, pose.z).lateral));
    for (const egg of eggsHit(pose, taken)) taken.add(egg);
    if (kart.overEdge) return { eggs: taken.size, end: 'edge', seconds, widest, pose };
    if (hitsGiant(pose)) return { eggs: taken.size, end: 'giant', seconds, widest, pose };
  }
  return { eggs: taken.size, end: 'time', seconds, widest, pose };
}

/** Slides toward the next egg, about as well as a person who sees it coming. */
const aimer = (pose: RoadPose, taken: ReadonlySet<number>) => {
  const car = projectRoad(pose.x, pose.z);
  const next = ROAD_EGGS.find((egg, index) => !taken.has(index) && egg.s > car.s + 20);
  return next ? Math.max(-1, Math.min(1, (next.lateral - car.lateral) / 40)) : 0;
};

describe('a run down the road', () => {
  it('gets to the giant egg with no thumb on the screen, but misses most eggs', () => {
    const run = drive(() => 0);
    assert.equal(run.end, 'giant');
    assert.ok(run.widest < 30, `wandered ${run.widest}`);
    assert.ok(run.eggs >= 1 && run.eggs <= 5, `hit ${run.eggs}`);
    assert.ok(run.seconds > 10 && run.seconds < 20, `${run.seconds} s`);
  });

  it('lets someone who aims hit every egg', () => {
    const run = drive(aimer);
    assert.equal(run.end, 'giant');
    assert.equal(run.eggs, ROAD_EGGS.length);
  });

  it('forgives a thumb that wanders from side to side', () => {
    const run = drive((_pose, _taken, seconds) => Math.sin(seconds * 4));
    assert.equal(run.end, 'giant');
  });

  it('still goes over the edge when someone holds on', () => {
    for (const side of [1, -1]) {
      const run = drive(() => side);
      assert.equal(run.end, 'edge');
      assert.ok(run.seconds > 2.2 && run.seconds < 5, `over the edge in ${run.seconds} s`);
    }
  });

  it('bounces the car back from the giant egg and leaves it facing the egg', () => {
    const { pose } = drive(() => 0);
    const rest = bumpPose(pose, 3);
    const gap = GIANT_S - projectRoad(rest.x, rest.z).s;
    assert.ok(gap > 230 && gap < 330, `gap ${gap}`);
    assert.equal(rest.speed, 0);
  });
});
