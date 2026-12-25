import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOverEdge, partLoose, partSeated, REBUILD_SECONDS, ROAD_RIM, startFall, stepFall, type Fall } from './fall';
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

  it('drops past the road and not through it, wherever the car goes over', () => {
    const start = roadSpawn(tune);
    for (const sample of roadSamples()) {
      for (const side of [-1, 1]) {
        for (const [along, outward] of [[320, 0], [230, 200], [40, 20]] as const) {
          const lateral = 101 * side;
          const at = { ...start, x: sample.x + sample.nx * lateral, y: sample.height, z: sample.z + sample.nz * lateral };
          let fall = startFall(
            { ...at, yaw: Math.atan2(sample.tz, sample.tx), vx: sample.tx * along + sample.nx * outward * side, vz: sample.tz * along + sample.nz * outward * side },
            68,
          );
          while (fall.phase === 'tipping' || (fall.phase === 'falling' && fall.middle.y > sample.height - 60)) {
            fall = stepFall(fall, 1 / 60, start);
            if (fall.middle.y > sample.height) continue;
            const gap = Math.abs(projectRoad(fall.middle.x, fall.middle.z).lateral) - roadHalfWidth(68) - ROAD_RIM;
            assert.ok(gap > 0, `the middle is ${gap.toFixed(0)} mm over the road at ${sample.s.toFixed(0)}`);
          }
        }
      }
    }
  });

  for (const steer of [-20, 20]) {
    it(`tips over, picks up speed, falls apart and rebuilds at the start line, steering ${steer}`, () => {
      const start = roadSpawn(tune);
      let fall = startFall(driveOff(steer), 68);
      let seconds = 0;
      let before = fall;
      let deepest = 0;
      let allLoose = false;
      while (fall.phase !== 'done' && seconds < 5) {
        fall = stepFall(fall, 1 / 60, start);
        seconds += 1 / 60;
        if (fall.phase === 'falling' || fall.phase === 'tipping') {
          const jump = Math.hypot(fall.x - before.x, fall.y - before.y, fall.z - before.z);
          assert.ok(jump < 50, `jumped ${jump} mm in one frame`);
          assert.ok(fall.tip >= before.tip, 'it never tips back');
          deepest = Math.min(deepest, fall.middle.y);
          allLoose = partLoose(fall, 0) && partLoose(fall, 1);
        }
        before = fall;
      }
      assert.equal(fall.phase, 'done');
      assert.ok(deepest < -1000, `fell to ${deepest}`);
      assert.ok(allLoose, 'every part comes off');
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
