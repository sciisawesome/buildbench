import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createKart,
  formatLapTime,
  stepKart,
  type KartState,
} from './kart';
import { boostStripSamples, projectRoad, START_LINE_S, ROAD_MAX_SPEED, ROAD_MAX_SPEED_LEGACY, ROAD_SPEED_MPS, roadHalfWidth, roadPoint, roadSamples, roadSpawn, stepRoadPose, type RoadPose } from './road';
import { stepSteerAngle } from './steer';
import type { TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

function rolling(): { pose: RoadPose; kart: KartState } {
  const pose = { ...roadSpawn(tune), speed: 48 };
  return { pose, kart: createKart(projectRoad(pose.x, pose.z).s) };
}

function hold(
  pose: RoadPose,
  kart: KartState,
  seconds: number,
  steer: number,
  drift: boolean,
): { pose: RoadPose; kart: KartState } {
  let nextPose = pose;
  let nextKart = kart;
  const steps = Math.round(seconds / 0.05);
  for (let i = 0; i < steps; i += 1) {
    const stepped = stepKart(nextPose, nextKart, 0.05, { throttle: 1, steerDeg: steer, drift, maxSteer: 30 }, tune);
    nextPose = stepped.pose;
    nextKart = stepped.kart;
  }
  return { pose: nextPose, kart: nextKart };
}

describe('mario kart drive feel', () => {
  it('keeps hopMm at 0 and ignores a held drift input', () => {
    const start = rolling();
    const startRide = start.pose.y - projectRoad(start.pose.x, start.pose.z).height;
    let pose = start.pose;
    let kart = start.kart;
    let maxHop = 0;
    let maxLand = 0;
    let maxRide = startRide;
    for (let i = 0; i < 8; i += 1) {
      const stepped = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 22, drift: true, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
      maxHop = Math.max(maxHop, kart.hopMm);
      maxLand = Math.max(maxLand, kart.landPulse);
      maxRide = Math.max(maxRide, pose.y - projectRoad(pose.x, pose.z).height);
      assert.equal(kart.hopping, false);
    }
    assert.equal(maxHop, 0);
    assert.equal(maxLand, 0);
    assert.ok(Math.abs(maxRide - startRide) < 0.05, `ride rose ${maxRide - startRide}`);
    assert.equal(kart.drifting, false);
    assert.equal(kart.slip, 0);
    assert.equal(kart.spark, 0);
    assert.equal(kart.boost, 0);
  });

  it('does not slide, spark, or boost when drift is held and released', () => {
    const held = hold(rolling().pose, rolling().kart, 1.9, 24, true);
    assert.equal(held.kart.drifting, false);
    assert.equal(held.kart.slip, 0);
    assert.equal(held.kart.spark, 0);
    assert.equal(held.kart.dust, false);
    const released = stepKart(held.pose, held.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(released.kart.turboLeft, 0);
    assert.equal(released.kart.boost, 0);
    assert.equal(released.kart.spark, 0);
  });

  it('does not surge when the car rolls over a former boost-strip location', () => {
    const strips = boostStripSamples();
    assert.equal(strips.length, 3);
    for (const strip of strips) {
      const pose: RoadPose = {
        ...roadSpawn(tune),
        x: strip.x - strip.tx * 28,
        z: strip.z - strip.tz * 28,
        yaw: Math.atan2(strip.tz, strip.tx),
        speed: 55,
      };
      let kart = createKart(projectRoad(pose.x, pose.z).s);
      let stepped = { pose, kart };
      for (let i = 0; i < 12; i += 1) {
        stepped = stepKart(stepped.pose, stepped.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
        assert.equal(stepped.kart.boost, 0);
        assert.ok(stepped.pose.speed <= ROAD_MAX_SPEED + 0.01, `speed ${stepped.pose.speed}`);
      }
    }
  });

  it('increments the lap and keeps the best time after Start/Finish', () => {
    assert.equal(formatLapTime(14.83), '00:14.8');
    assert.equal(formatLapTime(18.4), '00:18.4');
    const near = projectRoad(0, 0);
    let pose = { ...roadSpawn(tune), speed: 40 };
    let kart = createKart(near.s);
    const warmup = hold(pose, kart, 0.4, 0, false);
    assert.equal(warmup.kart.lap, 1);
    assert.equal(warmup.kart.best, null);

    const endS = START_LINE_S - 30;
    let best = roadSamples()[0]!;
    for (const sample of roadSamples()) {
      if (Math.abs(sample.s - endS) < Math.abs(best.s - endS)) best = sample;
    }
    pose = { ...pose, x: best.x, z: best.z, yaw: Math.atan2(best.tz, best.tx), speed: 40 };
    kart = { ...createKart(best.s), lapArmed: true, lapTime: 12.4 };
    let crossed = false;
    for (let i = 0; i < 20; i += 1) {
      const stepped = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
      if (kart.lap === 2) {
        crossed = true;
        break;
      }
    }
    assert.equal(crossed, true);
    assert.ok(kart.best != null && kart.best > 12 && kart.best < 14);
    assert.ok(kart.lapTime < 0.2);
  });

  it('rebounds off a curb without spinning out and corners faster than the base step', () => {
    const spawned = roadSpawn(tune);
    let pose: RoadPose = { ...spawned, z: spawned.z + 180, speed: 52 };
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    let maxStep = 0;
    let pulsed = false;
    for (let i = 0; i < 12; i += 1) {
      const prev = pose.yaw;
      const stepped = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      let delta = stepped.pose.yaw - prev;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      maxStep = Math.max(maxStep, Math.abs(delta));
      pulsed = pulsed || stepped.kart.curbPulse > 0;
      pose = stepped.pose;
      kart = stepped.kart;
    }
    assert.ok(maxStep < 0.4, `yaw step ${maxStep}`);
    assert.equal(pulsed, true);
    assert.ok(Math.abs(projectRoad(pose.x, pose.z).lateral) <= roadHalfWidth(tune.trackWidth));

    let base = { ...roadSpawn(tune), speed: 60 };
    let crisp = { ...base };
    let feel = createKart(0);
    for (let i = 0; i < 10; i += 1) {
      base = stepRoadPose(base, 0.05, 1, 24, tune);
      const stepped = stepKart(crisp, feel, 0.05, { throttle: 1, steerDeg: 24, drift: false, maxSteer: 30 }, tune);
      crisp = stepped.pose;
      feel = stepped.kart;
    }
    const origin = roadSpawn(tune).yaw;
    assert.ok(Math.abs(crisp.yaw - origin) > Math.abs(base.yaw - origin));
  });

  it('starts steer, gas, and brake on the next physics step', () => {
    assert.equal(stepSteerAngle(0, -1, 30, 1 / 60), -30);
    const spawned = roadSpawn(tune);
    const kart = createKart(projectRoad(spawned.x, spawned.z).s);
    const gassed = stepKart(spawned, kart, 1 / 60, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.ok(gassed.pose.speed > spawned.speed + 1, `gas speed ${gassed.pose.speed}`);
    const rollingPose = { ...gassed.pose, speed: 80 };
    const braked = stepKart(rollingPose, gassed.kart, 1 / 60, { throttle: -1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.ok(braked.pose.speed < rollingPose.speed - 1, `brake speed ${braked.pose.speed}`);
    const steered = stepKart(
      { ...gassed.pose, speed: 48 },
      gassed.kart,
      1 / 60,
      { throttle: 1, steerDeg: -30, drift: false, maxSteer: 30 },
      tune,
    );
    assert.ok(Math.abs(steered.pose.yaw - gassed.pose.yaw) > 0.001, `yaw ${steered.pose.yaw}`);
  });

  it('raises normal top speed above the old 86-unit cap', () => {
    assert.ok(ROAD_MAX_SPEED > ROAD_MAX_SPEED_LEGACY);
    let pose = roadSpawn(tune);
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    for (let i = 0; i < 40; i += 1) {
      const stepped = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
    }
    assert.ok(pose.speed > ROAD_MAX_SPEED_LEGACY + 20, `top speed ${pose.speed}`);
    assert.ok(pose.speed <= ROAD_MAX_SPEED + 0.01, `capped ${pose.speed}`);
  });

  it('reaches 10 m/s, stops within a second, and stays on the road for a whole lap', () => {
    assert.equal(ROAD_MAX_SPEED / ROAD_SPEED_MPS, 10);
    let pose = roadSpawn(tune);
    let kart = createKart(0);
    let peak = 0;
    let widest = 0;
    for (let t = 0; t < 40 && kart.lap === 1; t += 1 / 60) {
      const here = projectRoad(pose.x, pose.z);
      const aim = roadPoint(here.s + 60 + pose.speed * 0.35);
      const turn = Math.atan2(aim.z - pose.z, aim.x - pose.x) - pose.yaw;
      const error = Math.atan2(Math.sin(turn), Math.cos(turn));
      // Full lock or nothing, the way the arrow keys steer.
      const steer = Math.abs(error) > 0.07 ? Math.sign(error) * 30 : 0;
      ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg: steer, maxSteer: 30 }, tune));
      peak = Math.max(peak, pose.speed);
      widest = Math.max(widest, Math.abs(projectRoad(pose.x, pose.z).lateral));
    }
    assert.equal(kart.lap, 2);
    assert.ok(peak > ROAD_MAX_SPEED - 1, `peak ${peak}`);
    assert.ok(widest < 40, `strayed ${widest}`);
    let braking = 0;
    while (pose.speed > 0 && braking < 3) {
      ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: -1, steerDeg: 0, maxSteer: 30 }, tune));
      braking += 1 / 60;
    }
    assert.ok(braking < 1, `braking ${braking}`);
  });

  it('holds the lap timer at zero until the car first crosses the start line', () => {
    let pose = roadSpawn(tune);
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    for (let i = 0; i < 20; i += 1) {
      const stepped = stepKart(pose, kart, 0.05, { throttle: 0, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
    }
    assert.equal(kart.lapClock, false);
    assert.equal(kart.lapTime, 0);
    const early = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(early.kart.lapClock, false);
    let moved = early;
    for (let i = 0; i < 60 && moved.kart.s < START_LINE_S; i += 1) {
      moved = stepKart(moved.pose, moved.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    }
    assert.equal(moved.kart.lapClock, true);
    const later = stepKart(moved.pose, moved.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.ok(later.kart.lapTime > 0, `lap time ${later.kart.lapTime}`);
  });
});
