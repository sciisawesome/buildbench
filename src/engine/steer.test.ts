import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stepSteerAngle } from './steer';

describe('steering ramp damping', () => {
  it('ramps toward full lock instead of snapping instantly', () => {
    const next = stepSteerAngle(0, 1, 30, 0.05);
    assert.ok(next > 0);
    assert.ok(next < 30);
    assert.ok(next < 8);
  });

  it('returns toward center with damping after the input is released', () => {
    let angle = 30;
    angle = stepSteerAngle(angle, 0, 30, 0.08);
    assert.ok(angle < 30);
    assert.ok(angle > 0);
    for (let i = 0; i < 40; i += 1) angle = stepSteerAngle(angle, 0, 30, 0.05);
    assert.equal(angle, 0);
  });
});
