import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { requirePart } from '../framework/parts-lookup';
import { portWorld, solveAssembly } from './assembly';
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

  it('keeps tie-rod eyelets and front hubs seated through full lock', () => {
    const params = defaultBuildParams();
    const assembly = solveAssembly(car01, params);
    for (const steer of [0, 30, -30]) {
      const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: steer }, assembly);
      for (const side of ['l', 'r'] as const) {
        const knuckleId = side === 'l' ? 'knuckle-l' : 'knuckle-r';
        const wheelId = side === 'l' ? 'wheel-fl' : 'wheel-fr';
        const linkId = side === 'l' ? 'link-l' : 'link-r';
        const knuckle = car01.parts.find((part) => part.id === knuckleId);
        const wheel = car01.parts.find((part) => part.id === wheelId);
        assert.ok(knuckle && wheel);
        const knucklePose = motion.transforms[knuckleId];
        const wheelPose = motion.transforms[wheelId];
        const linkPose = motion.transforms[linkId];
        assert.ok(knucklePose && wheelPose && linkPose);
        const arm = portWorld(knuckle, requirePart(knuckle.part).ports.find((port) => port.id === 'arm-pin')!, knucklePose, params);
        const stub = portWorld(knuckle, requirePart(knuckle.part).ports.find((port) => port.id === 'stub')!, knucklePose, params);
        const hub = portWorld(wheel, requirePart(wheel.part).ports.find((port) => port.id === 'hub')!, wheelPose, params);
        const half = tieLinkLength(params) / 2;
        const outer = add(linkPose.position, quatRotate(linkPose.rotation, [0, 0, half]));
        const eyeletGap = Math.hypot(outer[0] - arm.position[0], outer[1] - arm.position[1], outer[2] - arm.position[2]);
        const hubGap = Math.hypot(hub.position[0] - stub.position[0], hub.position[1] - stub.position[1], hub.position[2] - stub.position[2]);
        assert.equal(eyeletGap.toFixed(3), '0.000', `${side} eyelet gap ${eyeletGap} at ${steer}°`);
        assert.equal(hubGap.toFixed(3), '0.000', `${side} hub gap ${hubGap} at ${steer}°`);
      }
    }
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

  it('moves the rack and pinion at step 3 before tie-rods are installed', () => {
    const params = defaultBuildParams();
    const motion = solveMotion(car01, params, { rollDistance: 0, steerInput: 22 }, undefined, [
      'chassis',
      'rack',
      'steer-pinion',
    ]);
    assert.ok(Math.abs(motion.readouts.steerPinionDeg) > 1, `pinion ${motion.readouts.steerPinionDeg}`);
    assert.ok(Math.abs(motion.readouts.rackShiftMm) > 0.2, `rack ${motion.readouts.rackShiftMm}`);
    assert.equal(motion.transforms.rack?.position[2], motion.readouts.rackShiftMm);
    assert.equal(motion.readouts.innerSteerDeg, 0);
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
