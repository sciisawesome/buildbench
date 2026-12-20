import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { solveAssembly } from './assembly';
import { ALL_INSTANCE_IDS } from './build-flow';
import { runChecks } from './checks';
import { adviseExperiment, stepDrive } from './experiment';
import { defaultBuildParams } from './layout';
import { solveMotion } from './motion';

describe('run experiment', () => {
  it('lets an incomplete car be tested and reports the missing wheel', () => {
    const params = defaultBuildParams();
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 }, assembly);
    const advice = adviseExperiment(['chassis', 'rear-axle', 'wheel-rl', 'wheel-rr', 'wheel-fl'], runChecks(motion, params, assembly), params, 0);
    assert.equal(advice.mode, 'drag');
    assert.match(advice.note, /missing wheel|tilts/);
  });

  it('rolls a clean assembled car along a turn', () => {
    const params = { ...defaultBuildParams(), ackermann: 1 };
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 18 }, assembly);
    const advice = adviseExperiment(ALL_INSTANCE_IDS, runChecks(motion, params, assembly), params, 18);
    assert.equal(advice.mode, 'clean');
    const next = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 0 }, 0.2, advice, 90, 18, 1, 0);
    assert.ok(next.travel > 0);
    assert.ok(Math.abs(next.yaw) > 0);
  });

  it('coasts after a push and slows under rolling resistance', () => {
    const params = defaultBuildParams();
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 }, assembly);
    const advice = adviseExperiment(ALL_INSTANCE_IDS, runChecks(motion, params, assembly), params, 0);
    const pushed = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 0 }, 0.2, advice, 90, 0, 1, 0);
    assert.ok(pushed.speed > 0);
    const coast = stepDrive(pushed, 0.2, advice, 90, 0, 0, 0.2);
    assert.ok(coast.travel > pushed.travel);
    assert.ok(coast.speed < pushed.speed);
  });

  it('shows a jam note when steering lock binds, without blocking the test drive', () => {
    const params = {
      ...defaultBuildParams(),
      wheelRadius: 24,
      trackWidth: 55,
      wheelbase: 70,
      maxSteer: 40,
    };
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 40 }, assembly);
    const advice = adviseExperiment(ALL_INSTANCE_IDS, runChecks(motion, params, assembly), params, 40);
    assert.equal(advice.mode, 'lock');
    assert.equal(advice.shudder, true);
  });
});
