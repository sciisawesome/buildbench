import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DRIVE_OFF_SPEED,
  driveOffThrottle,
  HANDOVER_GO_MS,
  HANDOVER_LIVE_MS,
  HANDOVER_REDUCED_MS,
  HANDOVER_SETTLE_MS,
  HANDOVER_SQUAT_MS,
  handoverPhase,
  landingBounce,
  launchLean,
} from './handover';
import { createKart, stepKart } from './kart';
import { projectRoad, roadSpawn, START_LINE_S } from './road';
import type { TuneGeom } from './stunt';

const tune: TuneGeom = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

describe('drive-off', () => {
  it('settles, squats, goes, and hands over in about three seconds', () => {
    assert.ok(HANDOVER_LIVE_MS <= 3000);
    assert.equal(handoverPhase(0, false), 'settle');
    assert.equal(handoverPhase(HANDOVER_SETTLE_MS, false), 'squat');
    assert.equal(handoverPhase(HANDOVER_SETTLE_MS + HANDOVER_SQUAT_MS, false), 'go');
    assert.equal(handoverPhase(HANDOVER_LIVE_MS, false), 'ready');
  });

  it('sends reduced motion to ready inside 300 ms', () => {
    assert.ok(HANDOVER_REDUCED_MS < 300);
    assert.equal(handoverPhase(0, true), 'reduced');
    assert.equal(handoverPhase(HANDOVER_REDUCED_MS, true), 'ready');
  });

  it('presses the springs down, rebounds, and comes to rest before the car leans back', () => {
    assert.ok(landingBounce(HANDOVER_SETTLE_MS * 0.2) > 0.5);
    assert.ok(landingBounce(HANDOVER_SETTLE_MS * 0.7) < 0);
    assert.equal(landingBounce(HANDOVER_SETTLE_MS), 0);
    assert.equal(launchLean(HANDOVER_SETTLE_MS), 0);
    assert.ok(launchLean(HANDOVER_SETTLE_MS + HANDOVER_SQUAT_MS) > 0.04);
    assert.equal(launchLean(HANDOVER_LIVE_MS), 0);
  });

  it('gives the driver a rolling car at the start line, with the lap clock just starting', () => {
    let pose = roadSpawn(tune);
    let kart = createKart(projectRoad(pose.x, pose.z).s);
    for (let ms = 0; ms < HANDOVER_GO_MS; ms += 20) {
      const stepped = stepKart(pose, kart, 0.02, { throttle: driveOffThrottle(pose.speed), steerDeg: 0, maxSteer: 30 }, tune);
      pose = stepped.pose;
      kart = stepped.kart;
    }
    assert.ok(Math.abs(kart.s - START_LINE_S) < 12, `handed over at ${kart.s}`);
    assert.ok(Math.abs(pose.speed - DRIVE_OFF_SPEED) < 4, `speed ${pose.speed}`);
    assert.ok(kart.lapTime < 0.2, `lap time ${kart.lapTime}`);
  });
});
