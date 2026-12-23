import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createKart,
  formatLapTime,
  HOP_MM,
  stepKart,
  type KartState,
} from './kart';
import { boostStripSamples, projectRoad, ROAD_MAX_SPEED, ROAD_MAX_SPEED_LEGACY, roadHalfWidth, roadLength, roadSamples, roadSpawn, stepRoadPose, type RoadPose } from './road';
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
  it('hops about 12 mm when a drift starts, then lands', () => {
    const start = rolling();
    const air = stepKart(start.pose, start.kart, 0.07, { throttle: 1, steerDeg: 22, drift: true, maxSteer: 30 }, tune);
    assert.ok(air.kart.hopMm > HOP_MM - 0.2 && air.kart.hopMm <= HOP_MM);
    assert.ok(air.pose.y > start.pose.y + 10);
    const landed = hold(start.pose, start.kart, 0.14, 22, true);
    assert.ok(landed.kart.hopMm < 0.5);
    assert.ok(landed.kart.landPulse > 0);
  });

  it('holds a controlled 18 to 26 degree slip and looks into the drift', () => {
    const start = rolling();
    const slid = hold(start.pose, start.kart, 0.28, 24, true);
    const deg = Math.abs(slid.kart.slip) * (180 / Math.PI);
    assert.ok(deg >= 18 && deg <= 26, `slip ${deg}`);
    const look = Math.abs(slid.kart.lookAhead) * (180 / Math.PI);
    assert.ok(look >= 5 && look <= 7, `look ${look}`);
    assert.equal(slid.kart.spark, 0);
    assert.equal(slid.kart.dust, true);
  });

  it('fires a 0.75 s +28% mini-turbo after 0.8 s and a 1.35 s +45% burst after 1.9 s', () => {
    const tier1 = hold(rolling().pose, rolling().kart, 0.8, 20, true);
    assert.equal(tier1.kart.charge, 1);
    assert.equal(tier1.kart.spark, 1);
    const before = tier1.pose.speed;
    const released = stepKart(tier1.pose, tier1.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(released.kart.turboTier, 1);
    assert.ok(released.kart.turboLeft > 0.69 && released.kart.turboLeft <= 0.75);
    assert.equal(released.kart.boost, 0.28);
    assert.ok(released.pose.speed > before * 1.2);

    let cooled = released;
    let alive = 0;
    while (cooled.kart.turboLeft > 0 && alive < 40) {
      cooled = stepKart(cooled.pose, cooled.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      alive += 1;
    }
    assert.ok(alive * 0.05 >= 0.7 && alive * 0.05 <= 0.85, `tier1 window ${alive * 0.05}`);

    const early = hold(rolling().pose, rolling().kart, 0.5, 20, true);
    const noBurst = stepKart(early.pose, early.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(noBurst.kart.turboLeft, 0);
    assert.equal(noBurst.kart.boost, 0);

    const tier2 = hold(rolling().pose, rolling().kart, 1.9, 18, true);
    assert.equal(tier2.kart.charge, 2);
    assert.equal(tier2.kart.spark, 2);
    const superBefore = tier2.pose.speed;
    const superRelease = stepKart(tier2.pose, tier2.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(superRelease.kart.turboTier, 2);
    assert.ok(superRelease.kart.turboLeft > 1.29 && superRelease.kart.turboLeft <= 1.35);
    assert.equal(superRelease.kart.boost, 0.45);
    assert.ok(superRelease.pose.speed > superBefore * 1.35);
    let superFrames = 0;
    let running = superRelease;
    while (running.kart.turboLeft > 0 && superFrames < 50) {
      running = stepKart(running.pose, running.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      superFrames += 1;
    }
    assert.ok(superFrames * 0.05 >= 1.3 && superFrames * 0.05 <= 1.45, `tier2 window ${superFrames * 0.05}`);
  });

  it('surges +40% for 0.9 s when the car rolls over a boost strip', () => {
    const strips = boostStripSamples();
    assert.equal(strips.length, 3);
    const gaps = [
      Math.abs(strips[0]!.s - strips[1]!.s),
      Math.abs(strips[1]!.s - strips[2]!.s),
      Math.abs(strips[0]!.s - strips[2]!.s),
    ];
    for (const gap of gaps) assert.ok(gap > 300, `strip gap ${gap}`);
    const strip = strips[0]!;
    const pose: RoadPose = {
      ...roadSpawn(tune),
      x: strip.x - strip.tx * 28,
      z: strip.z - strip.tz * 28,
      yaw: Math.atan2(strip.tz, strip.tx),
      speed: 55,
    };
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    let stepped = { pose, kart };
    let hit = false;
    for (let i = 0; i < 12 && !hit; i += 1) {
      stepped = stepKart(stepped.pose, stepped.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      hit = stepped.kart.stripLeft > 0;
    }
    assert.equal(hit, true);
    assert.equal(stepped.kart.boost, 0.4);
    const before = 55;
    assert.ok(stepped.pose.speed > before * 1.25);
    let frames = 0;
    while (stepped.kart.stripLeft > 0 && frames < 30) {
      stepped = stepKart(stepped.pose, stepped.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      frames += 1;
    }
    assert.ok(frames * 0.05 >= 0.85 && frames * 0.05 <= 1, `strip window ${frames * 0.05}`);
  });

  it('increments the lap and keeps the best time after Start/Finish', () => {
    assert.equal(formatLapTime(14.83), '00:14.8');
    assert.equal(formatLapTime(18.4), '00:18.4');
    const length = roadLength();
    const near = projectRoad(0, 0);
    let pose = { ...roadSpawn(tune), speed: 40 };
    let kart = createKart(near.s);
    const warmup = hold(pose, kart, 0.4, 0, false);
    assert.equal(warmup.kart.lap, 1);
    assert.equal(warmup.kart.best, null);

    const endS = length - 30;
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

  it('holds the lap timer at zero until the car first moves', () => {
    let pose = roadSpawn(tune);
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    for (let i = 0; i < 20; i += 1) {
      const stepped = stepKart(pose, kart, 0.05, { throttle: 0, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
    }
    assert.equal(kart.lapClock, false);
    assert.equal(kart.lapTime, 0);
    const moved = stepKart(pose, kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.equal(moved.kart.lapClock, true);
    const later = stepKart(moved.pose, moved.kart, 0.05, { throttle: 1, steerDeg: 0, drift: false, maxSteer: 30 }, tune);
    assert.ok(later.kart.lapTime > 0, `lap time ${later.kart.lapTime}`);
  });
});
