import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bicycleYawRate, ROAD_STEER_LOCK_DEG, roadWheelSteerDeg } from './bicycle';
import { stepSteerAngle } from './steer';
import { stepStuntPose, type StuntPose, type TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

function spawn(): StuntPose {
  return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, travel: 0, speed: 0, vy: 0, vx: 0, vz: 0 };
}

function simulate(seconds: number, throttle: number, steerHold: number, start = spawn()): { pose: StuntPose; steer: number } {
  let pose = start;
  let steer = 0;
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    steer = stepSteerAngle(steer, steerHold, tune.maxSteer, dt);
    pose = stepStuntPose(pose, dt, throttle, steer, tune, false);
  }
  return { pose, steer };
}

describe('bicycle steering', () => {
  it('clamps road-wheel steer into a wide-arc lock', () => {
    assert.ok(ROAD_STEER_LOCK_DEG >= 22 && ROAD_STEER_LOCK_DEG <= 26);
    assert.equal(roadWheelSteerDeg(40), ROAD_STEER_LOCK_DEG);
    assert.equal(roadWheelSteerDeg(-40), -ROAD_STEER_LOCK_DEG);
  });

  it('produces zero yaw when forward speed is near zero', () => {
    assert.equal(bicycleYawRate(0, 30, 90), 0);
    assert.equal(bicycleYawRate(0.4, -30, 90), 0);
    const parked = simulate(2, 0, 1);
    assert.ok(Math.abs(parked.pose.yaw) < 0.02, `parked yaw ${parked.pose.yaw}`);
    assert.ok(Math.hypot(parked.pose.x, parked.pose.z) < 1.5, `parked drift ${parked.pose.x},${parked.pose.z}`);
  });

  it('holds full steer and full throttle on a wide forward arc without spinning past 120 degrees in 2s', () => {
    const run = simulate(2, 1, 1);
    const yawDeg = Math.abs(run.pose.yaw) * (180 / Math.PI);
    assert.ok(run.pose.x > 40, `forward progress ${run.pose.x}`);
    assert.ok(Math.abs(run.pose.z) > 4, `arc offset ${run.pose.z}`);
    assert.ok(yawDeg > 8, `turned too little ${yawDeg}`);
    assert.ok(yawDeg < 120, `spun too far ${yawDeg}`);
    assert.ok(run.pose.x > Math.abs(run.pose.z), 'arc stayed forward-biased');
  });

  it('self-centers the steering angle after the wheel is released', () => {
    let steer = 30;
    for (let i = 0; i < 24; i += 1) steer = stepSteerAngle(steer, 0, 30, 0.05);
    assert.equal(steer, 0);
    const held = simulate(0.6, 1, 1);
    let pose = held.pose;
    let angle = held.steer;
    const dt = 1 / 60;
    for (let i = 0; i < 90; i += 1) {
      angle = stepSteerAngle(angle, 0, 30, dt);
      pose = stepStuntPose(pose, dt, 1, angle, tune, false);
    }
    assert.ok(Math.abs(angle) < 0.2, `steer after release ${angle}`);
    assert.ok(pose.x > held.pose.x, 'kept rolling while the wheel centered');
  });
});
