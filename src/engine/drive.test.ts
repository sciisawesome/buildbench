import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { solveAssembly } from './assembly';
import { ALL_INSTANCE_IDS } from './build-flow';
import { runChecks } from './checks';
import {
  chaseCameraOffset,
  headingFromYaw,
  noseFromThreeRotationY,
  threeRotationYFromYaw,
  wheelSpinRadians,
} from './drive-heading';
import { adviseExperiment, stepDrive } from './experiment';
import { defaultBuildParams } from './layout';
import { quatRotate } from './math';
import { solveLinkage, solveMotion } from './motion';

function wheelSpinZ(rollDistance: number): number {
  const params = defaultBuildParams();
  const motion = solveMotion(car01, params, { rollDistance, steerInput: 0 });
  const wheel = motion.transforms['wheel-rl'];
  assert.ok(wheel);
  return 2 * Math.atan2(wheel.rotation[2], wheel.rotation[3]);
}

describe('drive heading and wheel spin', () => {
  it('aims the Three.js nose along the pose heading after applying -yaw', () => {
    for (const yaw of [0, 0.4, -0.7, Math.PI / 2, -Math.PI / 3]) {
      const heading = headingFromYaw(yaw);
      const nose = noseFromThreeRotationY(threeRotationYFromYaw(yaw));
      assert.ok(Math.abs(nose.x - heading.x) < 1e-12);
      assert.ok(Math.abs(nose.z - heading.z) < 1e-12);
    }
  });

  it('keeps the uncorrected Three.js +Y yaw on the opposite Z heading', () => {
    const yaw = 0.6;
    const heading = headingFromYaw(yaw);
    const mismatched = noseFromThreeRotationY(yaw);
    assert.ok(Math.abs(mismatched.z + heading.z) < 1e-12);
    assert.ok(Math.abs(mismatched.z - heading.z) > 0.5);
  });

  it('places the chase camera behind the pose heading', () => {
    const yaw = 0.5;
    const heading = headingFromYaw(yaw);
    const chase = chaseCameraOffset(yaw, 190);
    assert.ok(Math.abs(chase.x + heading.x * 190) < 1e-12);
    assert.ok(Math.abs(chase.z + heading.z * 190) < 1e-12);
    assert.ok(chase.z < 0);
  });

  it('drives forward along the nose and turns chassis yaw with the path', () => {
    const params = { ...defaultBuildParams(), ackermann: 1 };
    const assembly = solveAssembly(car01, params);
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 }, assembly);
    const advice = adviseExperiment(ALL_INSTANCE_IDS, runChecks(motion, params, assembly), params, 0);

    const straight = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 40 }, 0.2, advice, 90, 0, 1, 0);
    const heading = headingFromYaw(straight.yaw);
    const dist = Math.hypot(straight.x, straight.z);
    assert.ok(dist > 1);
    assert.ok(straight.x > 0);
    assert.ok(Math.abs(straight.x / dist - heading.x) < 1e-9);
    assert.ok(Math.abs(straight.z / dist - heading.z) < 1e-9);

    const right = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 40 }, 0.25, advice, 90, 18, 1, 0);
    assert.ok(right.yaw > 0);
    assert.ok(right.z > 0);
    const rightHeading = headingFromYaw(right.yaw);
    const rightNose = noseFromThreeRotationY(threeRotationYFromYaw(right.yaw));
    assert.ok(rightHeading.z > 0);
    assert.ok(Math.abs(rightNose.z - rightHeading.z) < 1e-12);

    const left = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 40 }, 0.25, advice, 90, -18, 1, 0);
    assert.ok(left.yaw < 0);
    assert.ok(left.z < 0);
    const leftHeading = headingFromYaw(left.yaw);
    const leftNose = noseFromThreeRotationY(threeRotationYFromYaw(left.yaw));
    assert.ok(leftHeading.z < 0);
    assert.ok(Math.abs(leftNose.z - leftHeading.z) < 1e-12);
  });

  it('locks left and right steer to matching wheel aim and yaw rate', () => {
    const params = { ...defaultBuildParams(), ackermann: 1 };
    const assembly = solveAssembly(car01, params);
    const rest = solveMotion(car01, params, { rollDistance: 0, steerInput: 0 }, assembly);
    const advice = adviseExperiment(ALL_INSTANCE_IDS, runChecks(rest, params, assembly), params, 0);

    const leftLink = solveLinkage(params, -30);
    const rightLink = solveLinkage(params, 30);
    assert.ok(leftLink.leftSteerDeg < 0);
    assert.ok(leftLink.rightSteerDeg < 0);
    assert.ok(rightLink.leftSteerDeg > 0);
    assert.ok(rightLink.rightSteerDeg > 0);
    assert.ok(Math.abs(leftLink.leftSteerDeg) > Math.abs(leftLink.rightSteerDeg));
    assert.ok(Math.abs(rightLink.rightSteerDeg) > Math.abs(rightLink.leftSteerDeg));

    const leftMotion = solveMotion(car01, params, { rollDistance: 0, steerInput: -30 }, assembly);
    const rightMotion = solveMotion(car01, params, { rollDistance: 0, steerInput: 30 }, assembly);
    const leftFl = quatRotate(leftMotion.transforms['wheel-fl']!.rotation, [1, 0, 0]);
    const leftFr = quatRotate(leftMotion.transforms['wheel-fr']!.rotation, [1, 0, 0]);
    const rightFl = quatRotate(rightMotion.transforms['wheel-fl']!.rotation, [1, 0, 0]);
    const rightFr = quatRotate(rightMotion.transforms['wheel-fr']!.rotation, [1, 0, 0]);
    assert.ok(leftFl[2] < 0, `left steer FL nose z ${leftFl[2]}`);
    assert.ok(leftFr[2] < 0, `left steer FR nose z ${leftFr[2]}`);
    assert.ok(rightFl[2] > 0, `right steer FL nose z ${rightFl[2]}`);
    assert.ok(rightFr[2] > 0, `right steer FR nose z ${rightFr[2]}`);

    const leftPose = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 40 }, 0.25, advice, 90, -18, 1, 0);
    const rightPose = stepDrive({ x: 0, z: 0, yaw: 0, travel: 0, speed: 40 }, 0.25, advice, 90, 18, 1, 0);
    assert.ok(leftPose.yaw < 0);
    assert.ok(leftPose.z < 0);
    assert.ok(rightPose.yaw > 0);
    assert.ok(rightPose.z > 0);
    assert.ok(leftPose.yaw < rightPose.yaw);
  });

  it('spins wheels backward on reverse travel and uses signed distance', () => {
    const params = defaultBuildParams();
    const radius = params.wheelRadius ?? 18;
    assert.ok(wheelSpinRadians(100, radius) < 0);
    assert.ok(wheelSpinRadians(-100, radius) > 0);
    assert.equal(wheelSpinRadians(100, radius), -100 / radius);

    const forward = wheelSpinZ(40);
    const reverse = wheelSpinZ(-40);
    assert.ok(forward < 0);
    assert.ok(reverse > 0);
    assert.ok(Math.abs(forward + reverse) < 1e-9);

    const motion = solveMotion(car01, params, { rollDistance: -100, steerInput: 0 });
    const expected = (-100 / radius) * (180 / Math.PI);
    assert.ok(Math.abs(motion.readouts.wheelRotationDeg - expected) < 1e-6);
  });
});
