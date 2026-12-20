import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { solveAssembly } from './assembly';
import { checkAckermannScrub, checkAxleFit, checkStability, runChecks } from './checks';
import { defaultBuildParams } from './layout';
import { solveMotion } from './motion';

describe('mechanical checks', () => {
  it('passes axle fit inside the 0.20–0.40 mm band', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 });
    const result = checkAxleFit(motion, params);
    assert.equal(result.level, 'pass');
  });

  it('cautions when the axle gap is too tight or too loose', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 });
    assert.equal(checkAxleFit(motion, { ...params, axleClearance: 0.1 }).level, 'caution');
    assert.equal(checkAxleFit(motion, { ...params, axleClearance: 0.5 }).level, 'caution');
  });

  it('cautions on a narrow track', () => {
    const params = { ...defaultBuildParams(), trackWidth: 55, wheelbase: 120 };
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 });
    assert.equal(checkStability(motion, params).level, 'caution');
  });

  it('cautions when Ackermann error exceeds 3 degrees', () => {
    const params = { ...defaultBuildParams(), ackermann: 1, maxSteer: 30 };
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 30 });
    const scrubbing = {
      ...motion,
      readouts: { ...motion.readouts, ackermannErrorDeg: 4.2 },
    };
    const result = checkAckermannScrub(scrubbing);
    assert.ok(Math.abs(scrubbing.readouts.ackermannErrorDeg) > 3);
    assert.equal(result.level, 'caution');
    assert.match(result.learn ?? '', /scrub/);
  });

  it('returns all six checks with plain-English reasons', () => {
    const params = defaultBuildParams();
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 40, steerInput: 12 }, assembly);
    const checks = runChecks(motion, params, assembly);
    assert.equal(checks.length, 6);
    for (const check of checks) {
      assert.ok(check.message.length > 0);
      assert.ok((check.learn ?? '').length > 0);
    }
  });
});
