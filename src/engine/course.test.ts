import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BARRIER_THICKNESS_MM,
  BARRIER_X,
  CONE_A,
  CONE_B,
  CONE_BASE_RADIUS_MM,
  CONE_SPACING_MM,
  COURSE_SPAWN,
  LOOP_RADIUS_MM,
  coneSpacingRatio,
  crashImpactX,
  figureEightPoint,
  passengerIntegrityPercent,
} from './course';
import { defaultBuildParams } from './layout';
import { idealAckermann } from './motion';

function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function mengerRadius(
  a: { x: number; z: number },
  b: { x: number; z: number },
  c: { x: number; z: number },
): number {
  const ab = dist(a, b);
  const bc = dist(b, c);
  const ca = dist(c, a);
  const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
  if (area2 < 1e-9) return Number.POSITIVE_INFINITY;
  return (ab * bc * ca) / (2 * area2);
}

describe('daylight drive course', () => {
  it('spaces the studio cones about 4.9× the default wheelbase', () => {
    assert.equal(CONE_B.x - CONE_A.x, CONE_SPACING_MM);
    assert.equal(CONE_A.x, -220);
    assert.equal(CONE_B.x, 220);
    assert.ok(Math.abs(coneSpacingRatio() - 440 / 90) < 0.02);
  });

  it('spawns the car facing into the figure-8', () => {
    assert.equal(COURSE_SPAWN.x, 0);
    assert.equal(COURSE_SPAWN.z, 250);
    assert.equal(COURSE_SPAWN.yaw, Math.PI);
  });

  it('traces a closed figure-8 around the cones', () => {
    const start = figureEightPoint(0);
    const mid = figureEightPoint(0.5);
    const end = figureEightPoint(1);
    assert.ok(dist(start, end) < 1e-9);
    assert.ok(Math.hypot(start.x, start.z) < 1e-6);
    const nearestMid = Math.min(dist(mid, CONE_A), dist(mid, CONE_B));
    assert.ok(nearestMid > 40);
  });

  it('keeps every figure-8 arc wider than the default Ackermann turning radius', () => {
    const params = defaultBuildParams();
    const rMin = idealAckermann(params, params.maxSteer ?? 30).radius;
    assert.ok(Math.abs(rMin - 90 / Math.tan((30 * Math.PI) / 180)) < 1e-9);
    assert.ok(LOOP_RADIUS_MM > rMin);

    const samples = 720;
    let minRadius = Number.POSITIVE_INFINITY;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < samples; i += 1) {
      const prev = figureEightPoint((i - 1) / samples);
      const cur = figureEightPoint(i / samples);
      const next = figureEightPoint((i + 1) / samples);
      const radius = mengerRadius(prev, cur, next);
      minRadius = Math.min(minRadius, radius);
      minX = Math.min(minX, cur.x);
      maxX = Math.max(maxX, cur.x);
      minZ = Math.min(minZ, cur.z);
      maxZ = Math.max(maxZ, cur.z);
      const onArcB = Math.abs(dist(cur, CONE_B) - LOOP_RADIUS_MM) < 0.6;
      const onArcA = Math.abs(dist(cur, CONE_A) - LOOP_RADIUS_MM) < 0.6;
      if (onArcA || onArcB) {
        assert.ok(radius > rMin, `arc radius ${radius} at t=${i / samples}`);
      }
    }
    assert.ok(minRadius > rMin, `path min curvature radius ${minRadius} <= ${rMin}`);
    assert.ok(Math.abs(maxX - minX - 810) < 2, `width ${maxX - minX}`);
    assert.ok(Math.abs(maxZ - minZ - 370) < 2, `height ${maxZ - minZ}`);
  });

  it('keeps COURSE_SPAWN clear of both cones and closes the chalk loop', () => {
    const spawn = { x: COURSE_SPAWN.x, z: COURSE_SPAWN.z };
    const clearance = 80;
    assert.ok(dist(spawn, CONE_A) > CONE_BASE_RADIUS_MM + clearance);
    assert.ok(dist(spawn, CONE_B) > CONE_BASE_RADIUS_MM + clearance);
    assert.ok(dist(figureEightPoint(0), figureEightPoint(1)) < 1e-9);
    let nearestChalk = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 360; i += 1) {
      nearestChalk = Math.min(nearestChalk, dist(spawn, figureEightPoint(i / 360)));
    }
    assert.ok(nearestChalk > 48, `spawn sits on the chalk (${nearestChalk} mm)`);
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
