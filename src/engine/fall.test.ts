import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOverEdge, partDrop, partSeated, REBUILD_SECONDS, startFall, stepFall, type Fall } from './fall';
import { createKart, stepKart } from './kart';
import { projectRoad, roadHalfWidth, roadSamples, roadSpawn, type RoadPose } from './road';

const tune = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };

function driveOff(steer: number): RoadPose {
  let pose: RoadPose = { ...roadSpawn(tune), speed: 160 };
  let kart = createKart(0);
  for (let i = 0; i < 240; i += 1) {
    ({ pose, kart } = stepKart(pose, kart, 1 / 60, { throttle: 1, steerDeg: i < 30 ? steer : 0, maxSteer: 30 }, tune));
    if (kart.overEdge) return pose;
  }
  return assert.fail('the car never left the road');
}

describe('falling off the road', () => {
  it('keeps the car on the road until the outer tires pass the rim', () => {
    const half = roadHalfWidth(68);
    assert.equal(isOverEdge(0, 68), false);
    assert.equal(isOverEdge(half - 34, 68), false);
    assert.equal(isOverEdge(half, 68), true);
    assert.equal(isOverEdge(-half, 68), true);
  });

  it('hangs clear of the road wherever the car goes over', () => {
    for (const sample of roadSamples()) {
      for (const side of [-1, 1]) {
        const lateral = 101 * side;
        const at = { ...roadSpawn(tune), x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral };
        const { hang } = startFall({ ...at, vx: sample.tx * 320, vz: sample.tz * 320 }, 68);
        const gap = Math.abs(projectRoad(hang.x, hang.z).lateral) - roadHalfWidth(68);
        assert.ok(gap > 60, `only ${gap.toFixed(0)} mm clear at ${sample.s.toFixed(0)}`);
      }
    }
  });

  for (const steer of [-20, 20]) {
    it(`loses every part, then rebuilds at the start line, steering ${steer}`, () => {
      const start = roadSpawn(tune);
      let fall = startFall(driveOff(steer), 68);
      let seconds = 0;
      let first = 0;
      let last = 0;
      while (fall.phase !== 'done' && seconds < 5) {
        fall = stepFall(fall, 1 / 60, start);
        seconds += 1 / 60;
        first = Math.max(first, partDrop(fall, 1, false).mm);
        last = Math.max(last, partDrop(fall, 0, true).mm);
        if (last === 0 && fall.phase === 'falling' && fall.time > 1.3) assert.ok(first > 300, 'the steering wheel is left on its own');
      }
      assert.equal(fall.phase, 'done');
      assert.ok(last > 200, `the last part fell ${last}`);
      assert.ok(seconds < 3.5, `took ${seconds} s`);
      assert.deepEqual([fall.x, fall.y, fall.z, fall.yaw], [start.x, start.y, start.z, start.yaw]);
    });
  }

  it('puts the first part back first, and every part back before the driver gets the car', () => {
    const at = (time: number): Fall => ({ ...startFall(roadSpawn(tune), 68), phase: 'rebuilding', time });
    assert.equal(partSeated(at(0), 0), 0);
    assert.ok(partSeated(at(0.7), 0) > partSeated(at(0.7), 1));
    assert.ok(partSeated(at(REBUILD_SECONDS), 1) > 0.999);
  });
});
