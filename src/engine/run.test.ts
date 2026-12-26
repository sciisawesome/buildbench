import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ROAD_BREAKS, roadEdges } from './breaks';
import { createKart, stepKart } from './kart';
import { projectRoad, ROAD_MAX_SPEED, roadLength, roadPoint, roadSpawn, type RoadPose } from './road';
import { ahead, bumpPose, comesBack, EGG_GOAL, easySteer, eggsHit, giantSpot, hitsGiant, REST, ROAD_EGGS, RUN_GRIP, runTopSpeed, unfinished } from './run';
import type { TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

interface Result {
  eggs: number;
  end: 'giant' | 'edge' | 'time';
  /** When the last egg was hit, or the run ended. */
  seconds: number;
  pose: RoadPose;
  giantS: number;
}

/** One go, until the car reaches the giant egg or leaves the road. */
function drive(thumb: (pose: RoadPose, taken: ReadonlySet<number>, seconds: number) => number): Result {
  let pose: RoadPose = { ...roadSpawn(tune), speed: 95 };
  let kart = createKart(0);
  const taken = new Set<number>();
  let eggs = 0;
  let giantS = -1;
  let clock = 0;
  let began = 0;
  for (let seconds = 0; seconds < 60; seconds += 1 / 60) {
    if (giantS < 0) clock = seconds;
    const hand = thumb(pose, taken, seconds);
    began = Math.abs(hand) >= REST ? Math.sign(hand) : unfinished(pose, began);
    const steerDeg = easySteer(pose, hand, tune, began);
    ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg, maxSteer: 30, grip: RUN_GRIP, topSpeed: runTopSpeed(eggs) }, tune));
    if (kart.overEdge) return { eggs, end: 'edge', seconds: clock, pose, giantS };
    if (giantS >= 0) {
      if (hitsGiant(pose, giantS)) return { eggs, end: 'giant', seconds: clock, pose, giantS };
      continue;
    }
    for (const egg of eggsHit(pose, taken)) {
      taken.add(egg);
      eggs += 1;
    }
    for (const egg of taken) if (comesBack(kart.s, ROAD_EGGS[egg]!.s)) taken.delete(egg);
    if (eggs >= EGG_GOAL) giantS = giantSpot(kart.s);
  }
  return { eggs, end: 'time', seconds: clock, pose, giantS };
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
    const lane = gap ? (gap.left + gap.right) / 2 : (egg?.lateral ?? 0);
    const here = roadPoint(car.s);
    const along = Math.atan2(here.tz, here.tx);
    // Where the car would be a moment from now if it went straight on, and how much it is still moving over.
    const soon = projectRoad(then.x + here.tx * speed * 0.3, then.z + here.tz * speed * 0.3).lateral;
    const thumb = (lane - soon - speed * Math.sin(wrap(then.yaw - along)) * (lag + 0.05)) / 70;
    return Math.abs(thumb) < 0.07 ? 0 : Math.max(-1, Math.min(1, thumb));
  };
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

describe('a run down the road', () => {
  it('turns the car to the side of the thumb, and never without one', () => {
    for (let s = 100; s < 6900; s += 90) {
      const road = roadPoint(s);
      for (const lateral of [-70, 0, 70]) {
        for (const off of [-0.1, 0]) {
          const pose = { ...roadSpawn(tune), x: road.x + road.nx * lateral, z: road.z + road.nz * lateral, yaw: Math.atan2(road.tz, road.tx) + off, speed: 320 };
          assert.equal(easySteer(pose, 0, tune), 0);
          assert.ok(easySteer(pose, 0.6, tune) > 0, `pressed right at ${s}`);
          assert.ok(easySteer({ ...pose, yaw: pose.yaw - 2 * off }, -0.6, tune) < 0, `pressed left at ${s}`);
        }
      }
    }
  });

  it('moves the car over while the thumb is down, and then goes straight on in line with the road', () => {
    for (const side of [1, -1]) {
      let pose: RoadPose = { ...roadSpawn(tune), speed: 360 };
      let kart = createKart(0);
      let began = 0;
      const at: number[] = [];
      for (let frame = 0; frame < 66; frame += 1) {
        const hand = frame < 24 ? side : 0;
        began = hand ? side : unfinished(pose, began);
        ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg: easySteer(pose, hand, tune, began), maxSteer: 30, grip: RUN_GRIP, topSpeed: 360 }, tune));
        at.push(projectRoad(pose.x, pose.z).lateral * side);
      }
      assert.ok(at[23]! > 25, `moved ${at[23]} in 0.4 s`);
      assert.ok(at[45]! - at[23]! < 30, `slid on for ${at[45]! - at[23]!}`);
      assert.ok(Math.abs(at[65]! - at[45]!) < 4, `still drifting by ${at[65]! - at[45]!}`);
      assert.equal(began, 0);
    }
  });

  it('goes off the first bend when nobody steers', () => {
    const run = drive(() => 0);
    assert.equal(run.end, 'edge');
    assert.ok(run.eggs >= 1);
    assert.ok(run.seconds > 3, `${run.seconds} s`);
  });

  it('lets a quick driver get every egg in one go, and meet the giant one', () => {
    const run = drive(driver(0.2, 1.5));
    assert.equal(run.end, 'giant');
    assert.equal(run.eggs, EGG_GOAL);
    assert.ok(run.seconds > 15 && run.seconds < 35, `${run.seconds} s`);
  });

  it('gets faster with every egg', () => {
    assert.ok(runTopSpeed(0) > ROAD_MAX_SPEED);
    assert.ok(runTopSpeed(20) > runTopSpeed(19));
    assert.ok(runTopSpeed(EGG_GOAL) > runTopSpeed(0) * 1.8);
  });

  it('finds the giant egg a whole piece of road ahead, wherever the last small one was', () => {
    for (let s = 0; s < roadLength(); s += 70) {
      const spot = giantSpot(s);
      assert.ok(ahead(s, spot) >= 990 && ahead(s, spot) < 2600, `${spot} from ${s}`);
      for (const at of [spot - 290, spot, spot + 130]) assert.deepEqual(roadEdges(at), roadEdges(0));
    }
  });

  it('brings eggs back behind the car, and ahead of it after a fall', () => {
    assert.equal(comesBack(600, 500), false);
    assert.equal(comesBack(2100, 500), true);
    assert.equal(comesBack(0, 500), true);
    assert.equal(comesBack(0, 5000), true);
  });

  it('punishes a driver who never looks ahead', () => {
    assert.equal(drive(driver(0.42, 0.45)).end, 'edge');
  });

  it('always leaves room for the car, time to move over, and an egg that can be reached', () => {
    ROAD_BREAKS.forEach((gap, index) => {
      assert.ok(gap.right - gap.left > tune.trackWidth + 30, `break ${index} leaves ${gap.right - gap.left}`);
      const next = ROAD_BREAKS[index + 1];
      if (next) assert.ok((next.from - gap.to) / runTopSpeed(EGG_GOAL) > 0.6, `break ${index} to ${index + 1}`);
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
    }
  });

  it('bounces the car back from the giant egg and leaves it facing the egg', () => {
    const { pose, giantS } = drive(driver(0.2, 1.5));
    const rest = bumpPose(pose, 3);
    const gap = giantS - projectRoad(rest.x, rest.z).s;
    assert.ok(gap > 230 && gap < 330, `gap ${gap}`);
    assert.equal(rest.speed, 0);
  });
});
