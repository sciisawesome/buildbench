import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FAN_X,
  POTATO_COUNT,
  potatoRack,
  stepPotatoes,
  stepStuntPose,
  windForce,
  type StuntPose,
} from './stunt';

const pose: StuntPose = {
  x: FAN_X,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  travel: 0,
  speed: 60,
  vy: 0,
  vx: 60,
  vz: 0,
};

describe('stunt gauntlet', () => {
  it('builds a 15-potato bowling pyramid', () => {
    assert.equal(potatoRack().length, POTATO_COUNT);
  });

  it('pushes harder in crosswind when the track is narrow', () => {
    const wide = windForce(pose, { wheelbase: 110, trackWidth: 86, maxSteer: 28, wheelRadius: 18 });
    const narrow = windForce(pose, { wheelbase: 80, trackWidth: 56, maxSteer: 40, wheelRadius: 18 });
    assert.ok(narrow > wide);
  });

  it('bowls standing potatoes with impulse when the car arrives', () => {
    const rack = potatoRack();
    const hit = stepPotatoes(rack, { ...pose, x: rack[0]!.x, z: rack[0]!.z, speed: 80 }, {
      wheelbase: 90,
      trackWidth: 68,
      maxSteer: 30,
      wheelRadius: 18,
    }, 0.05);
    assert.ok(hit.bowled >= 1);
    assert.equal(hit.potatoes[0]?.standing, false);
  });

  it('keeps a straight full-throttle run inside the potato lane after the fan', () => {
    const tune = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };
    let run: StuntPose = { ...pose, x: 0, z: 0, speed: 0, vx: 0, vz: 0 };
    for (let i = 0; i < 240; i += 1) run = stepStuntPose(run, 1 / 60, 1, 0, tune, false);
    assert.ok(run.x > 300, `straight run x ${run.x}`);
    assert.ok(Math.abs(run.z) > 8, `fan drift too small ${run.z}`);
    assert.ok(Math.abs(run.z) < 40, `crosswind drift ${run.z}`);
  });

  it('bowls at least 8 potatoes on a straight center-lane hit', () => {
    let rack = potatoRack();
    const tune = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };
    for (let x = 390; x <= 470; x += 8) {
      rack = stepPotatoes(rack, { ...pose, x, z: 0, y: 0, speed: 90 }, tune, 0.05).potatoes;
    }
    const bowled = rack.filter((potato) => !potato.standing).length;
    assert.ok(bowled >= 8, `straight run bowled ${bowled}`);
  });
});
