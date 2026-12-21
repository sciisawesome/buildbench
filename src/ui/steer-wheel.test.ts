import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  beginWheelGesture,
  clampVisualDeg,
  HORIZONTAL_LOCK_PX,
  horizontalWheelDeg,
  moveWheelGesture,
  simulateWheelGesture,
  springVisualDeg,
  steerToVisualDeg,
  visualToSteerAxis,
  visualToSteerDeg,
  WHEEL_STEER_RATIO,
} from './steer-wheel';

function slide(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  steps = 12,
): ReturnType<typeof simulateWheelGesture> {
  const points = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    points.push({ x: startX + (endX - startX) * t, y: startY + (endY - startY) * t });
  }
  return simulateWheelGesture({ startX, startY }, points);
}

describe('steering wheel mapping', () => {
  it('keeps the 4:1 visual-to-steer ratio and lock clamps', () => {
    assert.equal(WHEEL_STEER_RATIO, 4);
    assert.equal(HORIZONTAL_LOCK_PX, 55);
    assert.equal(visualToSteerDeg(120), 30);
    assert.equal(visualToSteerDeg(-120), -30);
    assert.equal(visualToSteerDeg(40), 10);
    assert.equal(clampVisualDeg(180), 120);
    assert.equal(clampVisualDeg(-180), -120);
    assert.equal(steerToVisualDeg(30), 120);
    assert.equal(steerToVisualDeg(-15), -60);
    assert.equal(visualToSteerAxis(60), 0.5);
    assert.equal(steerToVisualDeg(30), visualToSteerDeg(120) * 4);
  });

  it('maps left drag to negative steer and right drag to positive steer', () => {
    const left = visualToSteerDeg(-48);
    const right = visualToSteerDeg(48);
    assert.ok(left < 0);
    assert.ok(right > 0);
    assert.equal(Math.sign(visualToSteerAxis(-12)), -1);
    assert.equal(Math.sign(visualToSteerAxis(12)), 1);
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

describe('pure horizontal steering wheel', () => {
  it('reaches full ±120° visual / ±30° steer after a 55px horizontal drag', () => {
    const left = slide(100, 100, 100 - HORIZONTAL_LOCK_PX, 100);
    const right = slide(100, 100, 100 + HORIZONTAL_LOCK_PX, 100);
    assert.ok(Math.abs(left.wheelDeg + 120) < 1e-9);
    assert.ok(Math.abs(right.wheelDeg - 120) < 1e-9);
    assert.ok(Math.abs(visualToSteerDeg(left.wheelDeg) + 30) < 1e-9);
    assert.ok(Math.abs(visualToSteerDeg(right.wheelDeg) - 30) < 1e-9);
    assert.ok(Math.abs(left.wheelDeg - visualToSteerDeg(left.wheelDeg) * 4) < 1e-9);
    assert.ok(Math.abs(right.wheelDeg - visualToSteerDeg(right.wheelDeg) * 4) < 1e-9);
  });

  it('uses the same horizontal model from the hub, rim, and outer grab radius', () => {
    const grabs = [
      [100, 100],
      [106, 100],
      [94, 100],
      [100, 108],
      [152, 100],
      [48, 100],
      [100, 48],
      [100, 152],
      [136, 136],
    ] as const;
    for (const [startX, startY] of grabs) {
      const left = slide(startX, startY, startX - HORIZONTAL_LOCK_PX, startY);
      const right = slide(startX, startY, startX + HORIZONTAL_LOCK_PX, startY + 18);
      assert.ok(Math.abs(left.wheelDeg + 120) < 1e-9, `left from ${startX},${startY}`);
      assert.ok(Math.abs(right.wheelDeg - 120) < 1e-9, `right from ${startX},${startY}`);
      assert.ok(Math.abs(visualToSteerDeg(left.wheelDeg) + 30) < 1e-9);
      assert.ok(Math.abs(visualToSteerDeg(right.wheelDeg) - 30) < 1e-9);
    }
  });

  it('ignores vertical travel and keeps svg visual degrees locked to steer × 4', () => {
    const vertical = slide(100, 100, 100, 40);
    assert.equal(vertical.wheelDeg, 0);
    const diagonal = slide(100, 100, 100 + HORIZONTAL_LOCK_PX / 2, 20);
    assert.ok(Math.abs(diagonal.wheelDeg - 60) < 0.01);
    assert.equal(diagonal.wheelDeg, visualToSteerDeg(diagonal.wheelDeg) * 4);
  });

  it('hard-clamps ±300px drags at full lock with zero opposite-direction flip', () => {
    const left = slide(100, 100, 100 - 300, 100, 30);
    const right = slide(100, 100, 100 + 300, 140, 30);
    assert.equal(left.wheelDeg, -120);
    assert.equal(right.wheelDeg, 120);
    assert.equal(visualToSteerDeg(left.wheelDeg), -30);
    assert.equal(visualToSteerDeg(right.wheelDeg), 30);
    assert.ok(left.wheelDeg < 0);
    assert.ok(right.wheelDeg > 0);

    let state = beginWheelGesture({ startX: 100, startY: 100, startWheelDeg: 0 });
    for (let x = 100; x >= -200; x -= 25) {
      state = moveWheelGesture(state, x, 100);
      assert.ok(state.wheelDeg <= 0, `left over-drag flipped to ${state.wheelDeg}`);
      assert.ok(state.wheelDeg >= -120);
    }
    assert.equal(state.wheelDeg, -120);

    state = beginWheelGesture({ startX: 100, startY: 100, startWheelDeg: 0 });
    for (let x = 100; x <= 400; x += 25) {
      state = moveWheelGesture(state, x, 80);
      assert.ok(state.wheelDeg >= 0, `right over-drag flipped to ${state.wheelDeg}`);
      assert.ok(state.wheelDeg <= 120);
    }
    assert.equal(state.wheelDeg, 120);
  });

  it('maps partial slides linearly from the grab point', () => {
    assert.ok(Math.abs(horizontalWheelDeg(0, HORIZONTAL_LOCK_PX / 2) - 60) < 1e-9);
    assert.ok(Math.abs(horizontalWheelDeg(0, -HORIZONTAL_LOCK_PX / 2) + 60) < 1e-9);
    const half = slide(80, 120, 80 + HORIZONTAL_LOCK_PX / 2, 120);
    assert.ok(Math.abs(half.wheelDeg - 60) < 0.01);
    assert.ok(Math.abs(visualToSteerDeg(half.wheelDeg) - 15) < 0.01);
  });
});
