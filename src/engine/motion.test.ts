import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { defaultBuildParams } from './layout';
import { add } from './math';
import { quatRotate } from './math';
import { idealAckermann, solveLinkage, solveMotion, steerJointY, tieLinkLength } from './motion';

describe('motion engine', () => {
  it('matches the reference turn radius at 20 degrees', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 20 });
    const expected = 90 / Math.tan((20 * Math.PI) / 180);
    assert.ok(Math.abs(motion.readouts.turnRadiusMm - expected) <= 0.5);
    assert.ok(Math.abs(expected - 247.3) < 0.1);
  });

  it('rolls wheels with distance over radius', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 100, steerInput: 0 });
    const expected = (100 / 18) * (180 / Math.PI);
    assert.ok(Math.abs(motion.readouts.wheelRotationDeg - expected) < 1e-6);
    assert.equal(motion.readouts.rearAxleRotationDeg, 0);
  });

  it('returns infinite radius when steering is straight', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 });
    assert.equal(motion.readouts.turnRadiusMm, Number.POSITIVE_INFINITY);
    assert.equal(motion.readouts.innerSteerDeg, 0);
  });

  it('splits inner and outer angles under Ackermann', () => {
    const params = { ...defaultBuildParams(), ackermann: 1 };
    const linkage = solveLinkage(params, 20);
    assert.equal(linkage.bound, false);
    assert.ok(Math.abs(linkage.rightSteerDeg) > Math.abs(linkage.leftSteerDeg) - 0.2);
    const ideal = idealAckermann(params, 20);
    assert.ok(ideal.inner > ideal.outer);
  });

  it('keeps both tie-rod links on their pins through full lock', () => {
    const params = defaultBuildParams();
    for (const steer of [-30, -12, 0, 12, 30]) {
      const motion = solveMotion(car01, params, { rollDistance: 40, steerInput: steer });
      const linkage = solveLinkage(params, steer);
      assert.equal(linkage.bound, false);
      for (const side of ['l', 'r'] as const) {
        const link = motion.transforms[side === 'l' ? 'link-l' : 'link-r'];
        assert.ok(link);
        const half = tieLinkLength(params) / 2;
        const inner = add(link.position, quatRotate(link.rotation, [0, 0, -half]));
        const outer = add(link.position, quatRotate(link.rotation, [0, 0, half]));
        const rackPin = side === 'l' ? linkage.leftRackPin : linkage.rightRackPin;
        const armPin = side === 'l' ? linkage.leftPin : linkage.rightPin;
        assert.ok(Math.hypot(inner[0] - rackPin[0], inner[1] - rackPin[1], inner[2] - rackPin[2]) < 0.08);
        assert.ok(Math.hypot(outer[0] - armPin[0], outer[1] - armPin[1], outer[2] - armPin[2]) < 0.08);
      }
      assert.ok(Math.abs(linkage.leftPin[1] - steerJointY(params)) < 1e-6);
    }
  });

  it('keeps readouts finite across the steer and roll range', () => {
    const params = defaultBuildParams();
    for (const steer of [-30, -15, 0, 15, 30]) {
      for (const roll of [0, 100, 600]) {
        const motion = solveMotion(car01, params, { rollDistance: roll, steerInput: steer });
        for (const value of Object.values(motion.readouts)) {
          if (value === Number.POSITIVE_INFINITY) continue;
          assert.equal(Number.isFinite(value), true);
        }
      }
    }
  });
});
