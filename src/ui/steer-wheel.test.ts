import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  blendWheelVisual,
  clampVisualDeg,
  pointerAngle,
  springVisualDeg,
  startsNearCenterOrTop,
  steerToVisualDeg,
  unwrapRadians,
  visualToSteerAxis,
  visualToSteerDeg,
  WHEEL_STEER_RATIO,
} from './steer-wheel';

describe('steering wheel mapping', () => {
  it('keeps the 4:1 visual-to-steer ratio and lock clamps', () => {
    assert.equal(WHEEL_STEER_RATIO, 4);
    assert.equal(visualToSteerDeg(120), 30);
    assert.equal(visualToSteerDeg(-120), -30);
    assert.equal(visualToSteerDeg(40), 10);
    assert.equal(clampVisualDeg(180), 120);
    assert.equal(clampVisualDeg(-180), -120);
    assert.equal(steerToVisualDeg(30), 120);
    assert.equal(steerToVisualDeg(-15), -60);
    assert.equal(visualToSteerAxis(60), 0.5);
  });

  it('maps counterclockwise / left to negative steer and clockwise / right to positive steer', () => {
    const left = visualToSteerDeg(-48);
    const right = visualToSteerDeg(48);
    assert.ok(left < 0);
    assert.ok(right > 0);
    assert.equal(Math.sign(visualToSteerAxis(-12)), -1);
    assert.equal(Math.sign(visualToSteerAxis(12)), 1);
  });

  it('unwraps atan2 deltas across the ±180° seam', () => {
    const from = pointerAngle(-1, 0.05);
    const to = pointerAngle(-1, -0.05);
    const raw = to - from;
    assert.ok(Math.abs(raw) > Math.PI);
    const unwrapped = unwrapRadians(raw);
    assert.ok(Math.abs(unwrapped) < 0.2);
  });

  it('treats clockwise pointer travel as a positive visual turn', () => {
    const start = pointerAngle(40, 0);
    const next = pointerAngle(0, 40);
    const deltaDeg = (unwrapRadians(next - start) * 180) / Math.PI;
    assert.ok(deltaDeg > 80);
    assert.ok(visualToSteerDeg(deltaDeg) > 0);
  });

  it('blends a horizontal thumb-slide when the grab starts near the hub or top', () => {
    assert.equal(startsNearCenterOrTop(62, 62, 62, 62, 52), true);
    assert.equal(startsNearCenterOrTop(62, 18, 62, 62, 52), true);
    assert.equal(startsNearCenterOrTop(110, 62, 62, 62, 52), false);
    const slid = blendWheelVisual({
      startVisual: 0,
      circularVisual: 1.2,
      horizontalDx: 62,
      orbitDeg: 1.2,
      forgive: true,
    });
    assert.ok(slid > 40);
    const orbited = blendWheelVisual({
      startVisual: 0,
      circularVisual: 48,
      horizontalDx: 8,
      orbitDeg: 48,
      forgive: true,
    });
    assert.ok(Math.abs(orbited - 48) < 0.001);
  });

  it('eases spring-back to center within the damped window', () => {
    assert.equal(springVisualDeg(80, 0), 80);
    const mid = springVisualDeg(80, 130);
    assert.ok(mid < 80);
    assert.ok(mid > 0);
    assert.equal(springVisualDeg(80, 260), 0);
    assert.equal(springVisualDeg(-40, 400), 0);
  });
});
