import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ROAD_BREAKS, roadEdges } from './breaks';
import { createKart, stepKart } from './kart';
import { projectRoad, ROAD_MAX_SPEED, roadPoint, roadSpawn, type RoadPose } from './road';
import { bumpPose, easySteer, eggsHit, GIANT_S, hitsGiant, leanOnRim, ROAD_EGGS, RUN_GRIP, runTopSpeed } from './run';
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
    ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg, maxSteer: 30, grip: RUN_GRIP, topSpeed: runTopSpeed(kart.s) }, tune));
    for (const egg of eggsHit(pose, taken)) taken.add(egg);
    const rim = leanOnRim(pose, worn, 1 / 60, tune);
    ({ pose, worn } = rim);
    if (kart.overEdge && !rim.touching) return { eggs: taken.size, end: 'edge', seconds, pose };
    if (hitsGiant(pose)) return { eggs: taken.size, end: 'giant', seconds, pose };
  }
  return { eggs: taken.size, end: 'time', seconds, pose };
}

/** Heads for the next egg or for what is left of the road, the way a person does: `lag` seconds late. */
function driver(lag: number, sees = 1.3) {
  const seen: RoadPose[] = [];
  return (pose: RoadPose, taken: ReadonlySet<number>) => {
    seen.push(pose);
    const then = seen[Math.max(0, seen.length - 1 - Math.round(lag * 60))] ?? pose;
    const car = projectRoad(then.x, then.z);
    const speed = Math.max(200, then.speed);
    const gap = ROAD_BREAKS.find((each) => each.to > car.s - 20 && each.from - car.s < speed * sees);
    const egg = ROAD_EGGS.find((each, index) => !taken.has(index) && each.s > car.s + 60 && each.s - car.s < speed * sees);
    const lane = gap ? (gap.left + gap.right) / 2 : (egg?.lateral ?? 0) * 0.8;
    const near = roadPoint(car.s + speed * 0.15);
    const next = roadPoint(car.s + speed * 0.15 + 40);
    const along = Math.atan2(near.tz, near.tx);
    const bend = wrap(Math.atan2(next.tz, next.tx) - along) / 40;
    const goal = Math.max(-0.45, Math.min(0.45, (lane - car.lateral) * 0.008));
    const thumb = (bend * speed) / 2.6 + 2 * goal - wrap(then.yaw - along);
    return Math.abs(thumb) < 0.07 ? 0 : Math.max(-1, Math.min(1, thumb));
  };
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

describe('a run down the road', () => {
  it('never turns the car without a thumb, or against it', () => {
    for (let s = 100; s < 6900; s += 90) {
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
    assert.ok(run.seconds > 12 && run.seconds < 20, `${run.seconds} s`);
  });

  it('keeps getting faster', () => {
    assert.equal(runTopSpeed(0), ROAD_MAX_SPEED);
    assert.ok(runTopSpeed(GIANT_S) > ROAD_MAX_SPEED * 1.8);
  });

  it('punishes a driver who never looks ahead', () => {
    assert.equal(drive(driver(0.42, 0.45)).end, 'edge');
  });

  it('always leaves room for the car, time to move over, and an egg that can be reached', () => {
    ROAD_BREAKS.forEach((gap, index) => {
      assert.ok(gap.right - gap.left > tune.trackWidth + 30, `break ${index} leaves ${gap.right - gap.left}`);
      const next = ROAD_BREAKS[index + 1];
      if (next) assert.ok((next.from - gap.to) / runTopSpeed(next.from) > 0.75, `break ${index} to ${index + 1}`);
    });
    for (const egg of ROAD_EGGS) {
      const { left, right } = roadEdges(egg.s);
      assert.ok(egg.lateral > left + 20 && egg.lateral < right - 20, `egg at ${egg.s} stands on nothing`);
    }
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
