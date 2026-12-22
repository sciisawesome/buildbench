import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car01 } from '../../registry/builds/car-01/build';
import { solveAssembly } from './assembly';
import { chassisDeckTop, defaultBuildParams } from './layout';
import { bicycleYawRate } from './bicycle';
import {
  closedCurbIndices,
  closedRibbonIndices,
  roadLoopSeam,
  roadSamples,
  roadShapeReport,
  roadSpawn,
  stepRoadPose,
  TREAD_LIFT,
} from './road';

describe('grounded road', () => {
  it('is a closed loop with a straight, a wide curve, and an S', () => {
    const shape = roadShapeReport();
    assert.ok(shape.length > 2000, `length ${shape.length}`);
    assert.ok(shape.straight > 500, `straight ${shape.straight}`);
    assert.ok(shape.minRadius > 320 && shape.minRadius < 520, `radius ${shape.minRadius}`);
    assert.ok(shape.signChanges >= 2, `sign changes ${shape.signChanges}`);
  });

  it('does not yaw at zero speed and plants the chassis on the road', () => {
    const tune = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };
    assert.equal(bicycleYawRate(0, 30, 90), 0);
    const spawned = roadSpawn(tune);
    let pose = spawned;
    pose = stepRoadPose({ ...pose, speed: 0 }, 0.05, 0, 30, tune);
    assert.ok(Math.abs(pose.yaw - spawned.yaw) < 1e-6);
    assert.ok(Math.abs(pose.y - (spawned.y)) < 1);
    let moved = spawned;
    for (let i = 0; i < 8; i += 1) moved = stepRoadPose(moved, 0.05, 1, 0, tune);
    assert.ok(moved.speed > 5);
    assert.equal(moved.pitch, 0);
    assert.ok(Math.abs(moved.y - TREAD_LIFT) < 12);
  });

  it('closes the asphalt and curbs back onto the first sample', () => {
    const seam = roadLoopSeam();
    assert.ok(seam.positionGap < 1e-4, `position gap ${seam.positionGap}`);
    assert.ok(seam.heightGap < 1e-4, `height gap ${seam.heightGap}`);
    assert.ok(seam.tangentGap < 1e-4, `tangent gap ${seam.tangentGap}`);
    const ribbon = closedRibbonIndices(seam.stations);
    const curb = closedCurbIndices(seam.stations);
    const from = (seam.stations - 2) * 4;
    const to = (seam.stations - 1) * 4;
    assert.ok(ribbon.includes(from) && ribbon.includes(to), 'ribbon misses the closing segment');
    assert.ok(curb.includes(from) && curb.includes(to), 'curb misses the closing segment');
    const samples = roadSamples();
    const prev = samples[seam.stations - 2];
    const end = samples[seam.stations - 1];
    assert.ok(prev && end);
    assert.ok(Math.hypot(end.x - prev.x, end.z - prev.z) > 1, 'closing segment has no length');
  });

  it('mounts the birch seat flush on the chassis deck', () => {
    const params = defaultBuildParams();
    const seat = solveAssembly(car01, params).poses.seat;
    assert.ok(seat);
    const seatMin = seat.position[1] - 1.2;
    const deck = chassisDeckTop(params);
    assert.ok(seatMin <= deck + 0.001);
    assert.ok(deck - seatMin <= 0.51);
  });
});
