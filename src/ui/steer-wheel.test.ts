import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  beginWheelGesture,
  clampVisualDeg,
  pointerAngle,
  simulateWheelGesture,
  springVisualDeg,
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
    assert.ok(slide(106, 100, 34, 100).wheelDeg < 0);
    assert.ok(slide(94, 100, 166, 100).wheelDeg > 0);
    assert.ok(slide(100, 108, 28, 108).wheelDeg < 0);
    assert.ok(slide(100, 108, 172, 108).wheelDeg > 0);
    assert.equal(beginWheelGesture({ startX: 106, startY: 100, startWheelDeg: 0, ...CENTER }).mode, 'horizontal');
  });

  it('treats straight horizontal rim slides as left/right, including hub crossings', () => {
    const three = rimPoint(3);
    const nine = rimPoint(9);
    const twelve = rimPoint(12);
    const six = rimPoint(6);
    const fourThirty = rimPoint(4.5);
    const sevenThirty = rimPoint(7.5);

    assert.ok(slide(three.x, three.y, three.x - 72, three.y).wheelDeg < 0);
    assert.ok(slide(nine.x, nine.y, nine.x + 72, nine.y).wheelDeg > 0);
    assert.ok(slide(twelve.x, twelve.y, twelve.x - 72, twelve.y).wheelDeg < 0);
    assert.ok(slide(twelve.x, twelve.y, twelve.x + 72, twelve.y).wheelDeg > 0);
    assert.ok(slide(six.x, six.y, six.x - 72, six.y).wheelDeg < 0);
    assert.ok(slide(six.x, six.y, six.x + 72, six.y).wheelDeg > 0);
    assert.ok(slide(fourThirty.x, fourThirty.y, fourThirty.x - 72, fourThirty.y).wheelDeg < 0);
    assert.ok(slide(fourThirty.x, fourThirty.y, fourThirty.x + 72, fourThirty.y).wheelDeg > 0);
    assert.ok(slide(sevenThirty.x, sevenThirty.y, sevenThirty.x - 72, sevenThirty.y).wheelDeg < 0);
    assert.ok(slide(sevenThirty.x, sevenThirty.y, sevenThirty.x + 72, sevenThirty.y).wheelDeg > 0);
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

  it('keeps 6 o clock and 12 o clock circular arcs on the correct steering sign', () => {
    const six = rimPoint(6);
    const twelve = rimPoint(12);
    const sixCcw40 = simulateWheelGesture({ startX: six.x, startY: six.y, ...CENTER }, arcByDegrees(6, 40, false));
    const sixCcw120 = simulateWheelGesture({ startX: six.x, startY: six.y, ...CENTER }, arcByDegrees(6, 120, false));
    const sixCw120 = simulateWheelGesture({ startX: six.x, startY: six.y, ...CENTER }, arcByDegrees(6, 120, true));
    assert.equal(sixCcw40.mode, 'circular');
    assert.ok(sixCcw40.wheelDeg <= -36);
    assert.ok(visualToSteerDeg(sixCcw40.wheelDeg) <= -9);
    assert.ok(Math.abs(sixCcw120.wheelDeg + 120) < 0.01);
    assert.ok(Math.abs(sixCw120.wheelDeg - 120) < 0.01);

    const twelveCcw120 = simulateWheelGesture({ startX: twelve.x, startY: twelve.y, ...CENTER }, arcByDegrees(12, 120, false));
    const twelveCw120 = simulateWheelGesture({ startX: twelve.x, startY: twelve.y, ...CENTER }, arcByDegrees(12, 120, true));
    const twelveCcw400 = simulateWheelGesture({ startX: twelve.x, startY: twelve.y, ...CENTER }, arcByDegrees(12, 400, false));
    const twelveCw400 = simulateWheelGesture({ startX: twelve.x, startY: twelve.y, ...CENTER }, arcByDegrees(12, 400, true));
    assert.ok(Math.abs(twelveCcw120.wheelDeg + 120) < 0.01);
    assert.ok(Math.abs(twelveCw120.wheelDeg - 120) < 0.01);
    assert.ok(Math.abs(twelveCcw400.wheelDeg + 120) < 0.01);
    assert.ok(Math.abs(twelveCw400.wheelDeg - 120) < 0.01);
  });

  it('holds 3 o clock and 9 o clock circular arcs through 400° over-drag', () => {
    for (const hour of [3, 9]) {
      const start = rimPoint(hour);
      const ccw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, arcByDegrees(hour, 400, false));
      const cw = simulateWheelGesture({ startX: start.x, startY: start.y, ...CENTER }, arcByDegrees(hour, 400, true));
      assert.equal(ccw.mode, 'circular');
      assert.equal(cw.mode, 'circular');
      assert.ok(Math.abs(ccw.wheelDeg + 120) < 0.01);
      assert.ok(Math.abs(cw.wheelDeg - 120) < 0.01);
    }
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
