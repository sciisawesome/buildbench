import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HANDOVER_CHECK_BRAKE_MS,
  HANDOVER_CHECK_DRIVE_MS,
  HANDOVER_CHECK_STEER_MS,
  HANDOVER_FADE_MS,
  HANDOVER_LIVE_MS,
  HANDOVER_REDUCED_MS,
  HANDOVER_STEER_DEG,
  handoverCheckMotion,
  handoverPhase,
} from './handover';

describe('handover timeline', () => {
  it('reaches live controls at 2750 ms, after the 1500 ms camera arc', () => {
    assert.equal(HANDOVER_LIVE_MS, 2750);
    assert.ok(HANDOVER_LIVE_MS <= 2950);
    assert.equal(handoverPhase(0, false), 'fade');
    assert.equal(handoverPhase(HANDOVER_FADE_MS, false), 'check');
    assert.equal(handoverPhase(HANDOVER_FADE_MS + 1000, false), 'road');
    assert.equal(handoverPhase(HANDOVER_LIVE_MS, false), 'ready');
  });

  it('sends reduced motion to ready inside 300 ms', () => {
    assert.ok(HANDOVER_REDUCED_MS < 300);
    assert.equal(handoverPhase(0, true), 'reduced');
    assert.equal(handoverPhase(HANDOVER_REDUCED_MS, true), 'ready');
  });

  it('runs the self-check as one wheel turn, a 15 degree steer sweep, then a brake clamp', () => {
    const radius = 18;
    const drive = handoverCheckMotion(HANDOVER_CHECK_DRIVE_MS, radius);
    assert.ok(Math.abs(drive.rollDistance - Math.PI * 2 * radius) < 1e-6);
    assert.equal(Math.abs(drive.steerInput), 0);

    const left = handoverCheckMotion(HANDOVER_CHECK_DRIVE_MS + HANDOVER_CHECK_STEER_MS / 3, radius);
    assert.ok(Math.abs(left.steerInput + HANDOVER_STEER_DEG) < 0.2);

    const right = handoverCheckMotion(HANDOVER_CHECK_DRIVE_MS + (HANDOVER_CHECK_STEER_MS * 2) / 3, radius);
    assert.ok(Math.abs(right.steerInput - HANDOVER_STEER_DEG) < 0.2);

    const clamp = handoverCheckMotion(
      HANDOVER_CHECK_DRIVE_MS + HANDOVER_CHECK_STEER_MS + HANDOVER_CHECK_BRAKE_MS / 2,
      radius,
    );
    assert.ok(clamp.brake > 0.95);
    assert.equal(clamp.steerInput, 0);
  });
});
