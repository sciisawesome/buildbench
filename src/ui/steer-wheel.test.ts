import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  beginWheelGesture,
  clampVisualDeg,
  moveWheelGesture,
  pointerAngle,
  simulateWheelGesture,
  springVisualDeg,
  stabilizeCircularDelta,
  steerToVisualDeg,
  unwrapRadians,
  visualToSteerAxis,
  visualToSteerDeg,
  WHEEL_STEER_RATIO,
} from './steer-wheel';

const CENTER = { centerX: 100, centerY: 100, radius: 52 };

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
  return simulateWheelGesture({ startX, startY, ...CENTER }, points);
}

function rimPoint(clockHours: number): { x: number; y: number } {
  const angle = ((clockHours % 12) / 12) * Math.PI * 2 - Math.PI / 2;
  return {
    x: CENTER.centerX + Math.cos(angle) * CENTER.radius,
    y: CENTER.centerY + Math.sin(angle) * CENTER.radius,
  };
}

function arcByDegrees(
  fromHours: number,
  degrees: number,
  clockwise: boolean,
  radius = CENTER.radius,
): Array<{ x: number; y: number }> {
  const steps = Math.max(8, Math.round(degrees / 5));
  const start = ((fromHours % 12) / 12) * Math.PI * 2;
  const sweep = ((clockwise ? 1 : -1) * degrees * Math.PI) / 180;
  const points = [];
  for (let i = 1; i <= steps; i += 1) {
    const turn = start + (sweep * i) / steps;
    const angle = turn - Math.PI / 2;
    points.push({
      x: CENTER.centerX + Math.cos(angle) * radius,
      y: CENTER.centerY + Math.sin(angle) * radius,
    });
  }
  return points;
}

function arcPoints(
  fromHours: number,
  toHours: number,
  clockwise: boolean,
  steps: number,
  radius = CENTER.radius,
): Array<{ x: number; y: number }> {
  let start = ((fromHours % 12) / 12) * Math.PI * 2;
  let end = ((toHours % 12) / 12) * Math.PI * 2;
  if (clockwise && end <= start) end += Math.PI * 2;
  if (!clockwise && end >= start) end -= Math.PI * 2;
  const points = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const turn = start + (end - start) * t;
    const angle = turn - Math.PI / 2;
    points.push({
      x: CENTER.centerX + Math.cos(angle) * radius,
      y: CENTER.centerY + Math.sin(angle) * radius,
    });
  }
  return points;
}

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

  it('eases spring-back to center within the damped window', () => {
    assert.equal(springVisualDeg(80, 0), 80);
    const mid = springVisualDeg(80, 130);
    assert.ok(mid < 80);
    assert.ok(mid > 0);
    assert.equal(springVisualDeg(80, 260), 0);
    assert.equal(springVisualDeg(-40, 400), 0);
  });
});

describe('steering wheel gesture state machine', () => {
  it('locks a hub-centre grab into horizontal slides with the correct sign', () => {
    const left = slide(100, 100, 28, 100);
    const right = slide(100, 100, 172, 100);
    assert.equal(left.mode, 'horizontal');
    assert.equal(right.mode, 'horizontal');
    assert.equal(left.wheelDeg, -120);
    assert.equal(right.wheelDeg, 120);
    assert.equal(visualToSteerDeg(left.wheelDeg), -30);
    assert.equal(visualToSteerDeg(right.wheelDeg), 30);
  });

  it('keeps hub offsets on the same left/right sign without opposite-lock snaps', () => {
    const hubRightLeft = slide(106, 100, 34, 100);
    const hubLeftRight = slide(94, 100, 166, 100);
    const hubBelowLeft = slide(100, 108, 28, 108);
    const hubBelowRight = slide(100, 108, 172, 108);
    assert.equal(hubRightLeft.wheelDeg, -120);
    assert.equal(hubLeftRight.wheelDeg, 120);
    assert.equal(hubBelowLeft.wheelDeg, -120);
    assert.equal(hubBelowRight.wheelDeg, 120);
    assert.equal(visualToSteerDeg(hubRightLeft.wheelDeg), -30);
    assert.equal(visualToSteerDeg(hubLeftRight.wheelDeg), 30);
    assert.equal(beginWheelGesture({ startX: 106, startY: 100, startWheelDeg: 0, ...CENTER }).mode, 'horizontal');
    assert.equal(beginWheelGesture({ startX: 100, startY: 108, startWheelDeg: 0, ...CENTER }).mode, 'horizontal');
  });

  it('locks outer rim grabs into circular mode from the first pixel', () => {
    for (const hour of [12, 3, 6, 9]) {
      const start = rimPoint(hour);
      assert.equal(beginWheelGesture({ startX: start.x, startY: start.y, startWheelDeg: 0, ...CENTER }).mode, 'circular');
    }
  });

  it('orbits the rim counterclockwise and clockwise through wrap and over-drag', () => {
    const start = rimPoint(3);
    const ccw = simulateWheelGesture(
      { startX: start.x, startY: start.y, ...CENTER },
      [...arcPoints(3, 12, false, 10), ...arcPoints(12, 6, false, 12), ...arcPoints(6, 3, false, 18)],
    );
    const cw = simulateWheelGesture(
      { startX: start.x, startY: start.y, ...CENTER },
      [...arcPoints(3, 6, true, 10), ...arcPoints(6, 12, true, 12), ...arcPoints(12, 3, true, 18)],
    );
    assert.equal(ccw.mode, 'circular');
    assert.equal(cw.mode, 'circular');
    assert.equal(ccw.wheelDeg, -120);
    assert.equal(cw.wheelDeg, 120);

    const wrap = simulateWheelGesture(
      { startX: rimPoint(9).x, startY: rimPoint(9).y, ...CENTER },
      arcPoints(9, 8.5, false, 8),
    );
    assert.ok(wrap.wheelDeg < 0);
    assert.ok(Math.abs(wrap.wheelDeg) < 30);
  });

  it('keeps 6 o clock CCW arcs negative from the first sample', () => {
    const six = rimPoint(6);
    for (const degrees of [25, 40, 120]) {
      const points = arcByDegrees(6, degrees, false);
      let state = beginWheelGesture({ startX: six.x, startY: six.y, startWheelDeg: 0, ...CENTER });
      for (const point of points) {
        state = moveWheelGesture(state, point.x, point.y);
        assert.equal(state.mode, 'circular');
        assert.ok(state.wheelDeg <= 0, `6 o'clock CCW ${degrees}° went positive: ${state.wheelDeg}`);
      }
      if (degrees === 25) {
        assert.ok(state.wheelDeg <= -24);
        assert.ok(visualToSteerDeg(state.wheelDeg) <= -6);
      }
      if (degrees === 120) assert.ok(Math.abs(state.wheelDeg + 120) < 0.01);
    }
  });

  it('reaches full lock from 12, 3, 6, and 9 o clock and holds through 400°', () => {
    for (const hour of [12, 3, 6, 9]) {
      const start = rimPoint(hour);
      for (const degrees of [120, 400]) {
        const ccw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, arcByDegrees(hour, degrees, false));
        const cw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, arcByDegrees(hour, degrees, true));
        assert.equal(ccw.mode, 'circular');
        assert.equal(cw.mode, 'circular');
        assert.ok(Math.abs(ccw.wheelDeg + 120) < 0.01);
        assert.ok(Math.abs(cw.wheelDeg - 120) < 0.01);
        assert.ok(Math.abs(visualToSteerDeg(ccw.wheelDeg) + 30) < 0.01);
        assert.ok(Math.abs(visualToSteerDeg(cw.wheelDeg) - 30) < 0.01);
      }
    }
  });

  it('pins 360°+ over-rotation at full lock for fine and coarse pointer steps', () => {
    for (const step of [5, 30, 60, 90]) {
      for (const hour of [12, 3, 6, 9]) {
        const start = rimPoint(hour);
        const ccwPoints = [];
        const cwPoints = [];
        for (let turned = step; turned <= 420; turned += step) {
          const ccw = ((hour % 12) / 12) * Math.PI * 2 - (turned * Math.PI) / 180;
          const cw = ((hour % 12) / 12) * Math.PI * 2 + (turned * Math.PI) / 180;
          ccwPoints.push({
            x: CENTER.centerX + Math.cos(ccw - Math.PI / 2) * CENTER.radius,
            y: CENTER.centerY + Math.sin(ccw - Math.PI / 2) * CENTER.radius,
          });
          cwPoints.push({
            x: CENTER.centerX + Math.cos(cw - Math.PI / 2) * CENTER.radius,
            y: CENTER.centerY + Math.sin(cw - Math.PI / 2) * CENTER.radius,
          });
        }
        const ccw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, ccwPoints);
        const cw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, cwPoints);
        assert.equal(ccw.wheelDeg, -120, `CCW ${step}° steps from ${hour} flipped to ${ccw.wheelDeg}`);
        assert.equal(cw.wheelDeg, 120, `CW ${step}° steps from ${hour} flipped to ${cw.wheelDeg}`);
        assert.equal(visualToSteerDeg(ccw.wheelDeg), -30);
        assert.equal(visualToSteerDeg(cw.wheelDeg), 30);
      }
    }
  });

  it('does not flip sign when a coarse sample unwraps across ±180° at full lock', () => {
    assert.equal(stabilizeCircularDelta(160, -12, -120), 0);
    assert.equal(stabilizeCircularDelta(-160, 12, 120), 0);
    assert.ok(stabilizeCircularDelta(160, -12, -80) < 0);
    assert.ok(stabilizeCircularDelta(-160, 12, 80) > 0);
    const start = rimPoint(3);
    let state = beginWheelGesture({ startX: start.x, startY: start.y, startWheelDeg: 0, ...CENTER });
    for (const point of arcByDegrees(3, 120, false)) state = moveWheelGesture(state, point.x, point.y);
    assert.equal(state.wheelDeg, -120);
    const from = ((12 % 12) / 12) * Math.PI * 2;
    const jumpAngle = from - (200 * Math.PI) / 180 - Math.PI / 2;
    state = moveWheelGesture(
      state,
      CENTER.centerX + Math.cos(jumpAngle) * CENTER.radius,
      CENTER.centerY + Math.sin(jumpAngle) * CENTER.radius,
    );
    assert.equal(state.wheelDeg, -120);
    assert.ok(visualToSteerDeg(state.wheelDeg) < 0);
  });

  it('re-anchors circular tracking after a hub drift instead of jumping 180°', () => {
    const start = rimPoint(3);
    const throughHub = simulateWheelGesture(
      { startX: start.x, startY: start.y, ...CENTER },
      [
        ...arcPoints(3, 2, false, 6),
        { x: 100, y: 100 },
        { x: 100, y: 48 },
      ],
    );
    assert.equal(throughHub.mode, 'circular');
    assert.ok(throughHub.wheelDeg < 0);
    assert.ok(throughHub.wheelDeg > -120);
  });
});
