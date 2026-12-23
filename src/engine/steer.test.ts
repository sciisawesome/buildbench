import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stepSteerAngle } from './steer';

describe('steering ramp damping', () => {
  it('snaps to the held lock on the next step', () => {
    assert.equal(stepSteerAngle(0, 1, 30, 1 / 60), 30);
    assert.equal(stepSteerAngle(0, -1, 30, 1 / 60), -30);
    assert.equal(stepSteerAngle(0, 0.5, 30, 1 / 60), 15);
  });

  it('returns toward center with damping after the input is released', () => {
    let angle = 30;
    angle = stepSteerAngle(angle, 0, 30, 0.08);
    assert.ok(angle < 30);
    assert.ok(angle > 0);
    for (let i = 0; i < 40; i += 1) angle = stepSteerAngle(angle, 0, 30, 0.05);
    assert.equal(angle, 0);
  });

  it('hard-clamps past full lock without flipping sign', () => {
    let left = 0;
    let right = 0;
    for (let i = 0; i < 40; i += 1) {
      left = stepSteerAngle(left, -1, 30, 0.05);
      right = stepSteerAngle(right, 1, 30, 0.05);
      assert.ok(left <= 0);
      assert.ok(right >= 0);
    }
    assert.equal(left, -30);
    assert.equal(right, 30);
    assert.equal(stepSteerAngle(-30, -1, 30, 0.05), -30);
    assert.equal(stepSteerAngle(30, 1, 30, 0.05), 30);
  });
});
