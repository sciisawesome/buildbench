import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BARRIER_THICKNESS_MM,
  BARRIER_X,
  CONE_A,
  CONE_B,
  CONE_SPACING_MM,
  COURSE_SPAWN,
  coneSpacingRatio,
  crashImpactX,
  figureEightPoint,
  passengerIntegrityPercent,
} from './course';

describe('daylight drive course', () => {
  it('spaces the studio cones about 2.4× the default wheelbase', () => {
    assert.equal(CONE_B.x - CONE_A.x, CONE_SPACING_MM);
    assert.ok(Math.abs(coneSpacingRatio() - 2.4) < 0.08);
  });

  it('spawns the car facing into the figure-8', () => {
    assert.equal(COURSE_SPAWN.x, 0);
    assert.equal(COURSE_SPAWN.z, 110);
    assert.equal(COURSE_SPAWN.yaw, Math.PI);
  });

  it('traces a closed figure-8 around the cones', () => {
    const start = figureEightPoint(0);
    const mid = figureEightPoint(Math.PI);
    const end = figureEightPoint(Math.PI * 2);
    assert.ok(Math.hypot(start.x - end.x, start.z - end.z) < 1e-9);
    assert.ok(start.x > 100);
    assert.ok(mid.x < -100);
  });

  it('stops the Safety Test car flush on the barrier face', () => {
    const impact = crashImpactX(90, 18);
    const face = BARRIER_X - BARRIER_THICKNESS_MM / 2;
    assert.equal(impact, 148);
    assert.equal(impact + 90 / 2 + 18, face);
    assert.ok(impact + (90 + 24) / 2 <= face);
    const longNose = crashImpactX(120, 12);
    assert.equal(longNose + (120 + 24) / 2, face);
  });

  it('keeps default passenger integrity at 14% and within 11–19%', () => {
    assert.equal(passengerIntegrityPercent(90, 18), 14);
    assert.ok(passengerIntegrityPercent(70, 12) <= 19);
    assert.ok(passengerIntegrityPercent(120, 24) >= 11);
    assert.ok(passengerIntegrityPercent(120, 24) <= 19);
    assert.ok(passengerIntegrityPercent(70, 12) >= 11);
  });
});
