import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createKart, stepKart } from './kart';
import { projectRoad, roadPoint, roadSpawn, type RoadPose } from './road';
import { bumpPose, easySteer, eggsHit, GIANT_S, hitsGiant, leanOnRim, ROAD_EGGS, RUN_GRIP } from './run';
import type { TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

interface Result {
  eggs: number;
  end: 'giant' | 'edge' | 'time';
  seconds: number;
  pose: RoadPose;
}

function drive(thumb: (pose: RoadPose, taken: ReadonlySet<number>, seconds: number) => number): Result {
  let pose: RoadPose = { ...roadSpawn(tune), speed: 95 };
  let kart = createKart(0);
  const taken = new Set<number>();
  let worn = 0;
  let seconds = 0;
  for (; seconds < 40; seconds += 1 / 60) {
    const steerDeg = easySteer(pose, thumb(pose, taken, seconds), tune);
    ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg, maxSteer: 30, grip: RUN_GRIP }, tune));
    for (const egg of eggsHit(pose, taken)) taken.add(egg);
    const rim = leanOnRim(pose, worn, 1 / 60, tune);
    ({ pose, worn } = rim);
    if (kart.overEdge && !rim.touching) return { eggs: taken.size, end: 'edge', seconds, pose };
    if (hitsGiant(pose)) return { eggs: taken.size, end: 'giant', seconds, pose };
  }
  return { eggs: taken.size, end: 'time', seconds, pose };
}

/** Slides toward the next egg, or just along the road, the way a person does: `lag` seconds late. */
function driver(lag: number, wantsEggs = true) {
  const seen: RoadPose[] = [];
  return (pose: RoadPose, taken: ReadonlySet<number>) => {
    seen.push(pose);
    const then = seen[Math.max(0, seen.length - 1 - Math.round(lag * 60))] ?? pose;
    const car = projectRoad(then.x, then.z);
    const egg = ROAD_EGGS.find((each, index) => !taken.has(index) && each.s > car.s + 60);
    const lane = wantsEggs && egg && egg.s - car.s < 330 ? egg.lateral * 0.7 : 0;
    const goal = roadPoint(car.s + 190);
    const off = Math.atan2(goal.z + goal.nz * lane - then.z, goal.x + goal.nx * lane - then.x) - then.yaw;
    return Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.5));
  };
}

describe('a run down the road', () => {
  it('never turns the car without a thumb, or against it', () => {
    for (let s = 100; s < 4500; s += 90) {
      const road = roadPoint(s);
      for (const lateral of [-70, 0, 70]) {
        for (const off of [-0.6, 0, 0.6]) {
          const pose = { ...roadSpawn(tune), x: road.x + road.nx * lateral, z: road.z + road.nz * lateral, yaw: Math.atan2(road.tz, road.tx) + off, speed: 320 };
          assert.equal(easySteer(pose, 0, tune), 0);
          assert.ok(easySteer(pose, 0.6, tune) >= 0, `slid right at ${s}`);
          assert.ok(easySteer(pose, -0.6, tune) <= 0, `slid left at ${s}`);
        }
      }
    }
  });

  it('goes straight on past the first egg and off the first bend when nobody steers', () => {
    const run = drive(() => 0);
    assert.equal(run.end, 'edge');
    assert.ok(run.eggs >= 1);
    assert.ok(run.seconds > 4, `${run.seconds} s`);
  });

  it('lets a quick driver hit most of the eggs', () => {
    const run = drive(driver(0.2));
    assert.equal(run.end, 'giant');
    assert.ok(run.eggs >= 11, `hit ${run.eggs}`);
    assert.ok(run.seconds > 10 && run.seconds < 20, `${run.seconds} s`);
  });

  it('gets a slow driver to the giant egg too', () => {
    assert.equal(drive(driver(0.42)).end, 'giant');
    assert.equal(drive(driver(0.42, false)).end, 'giant');
  });

  it('still goes over the edge when someone holds on', () => {
    for (const side of [1, -1]) {
      const run = drive(() => side);
      assert.equal(run.end, 'edge');
      assert.ok(run.seconds > 1.6 && run.seconds < 5, `over the edge in ${run.seconds} s`);
    }
  });

  it('bounces the car back from the giant egg and leaves it facing the egg', () => {
    const { pose } = drive(driver(0.2));
    const rest = bumpPose(pose, 3);
    const gap = GIANT_S - projectRoad(rest.x, rest.z).s;
    assert.ok(gap > 230 && gap < 330, `gap ${gap}`);
    assert.equal(rest.speed, 0);
  });
});
