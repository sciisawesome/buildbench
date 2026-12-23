import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { CAR_LESSON } from '../../registry/builds/car-01/lesson';
import {
  ALL_INSTANCE_IDS,
  allInstalled,
  canPlace,
  installedFromStep,
  buildWhisper,
  nextOpenPart,
  stepCaption,
  stepFromInstalled,
  subsystemCompletedBy,
  tryPlace,
} from './build-flow';

describe('interactive build flow', () => {
  it('starts empty and advances the 22-step inside-out lesson', () => {
    assert.equal(ALL_INSTANCE_IDS.length, 41);
    assert.equal(CAR_LESSON.length, 22);
    assert.equal(stepFromInstalled([]), 1);
    assert.equal(stepFromInstalled(['chassis']), 2);
    assert.deepEqual(installedFromStep(1), ['chassis']);
    assert.equal(installedFromStep(22).length, ALL_INSTANCE_IDS.length);
    assert.equal(nextOpenPart([]), 'chassis');
    assert.equal(ALL_INSTANCE_IDS.at(-1), 'hub-rr');
  });

  it('seats mechanisms before the body and wheels', () => {
    const order = [...ALL_INSTANCE_IDS];
    assert.ok(order.indexOf('rack') < order.indexOf('body'));
    assert.ok(order.indexOf('caps') < order.indexOf('body'));
    assert.ok(order.indexOf('link-l') < order.indexOf('body'));
    assert.ok(order.indexOf('seat') < order.indexOf('body'));
    assert.ok(order.indexOf('body') < order.indexOf('wheel-fl'));
    assert.ok(order.indexOf('steer-wheel') < order.indexOf('wheel-rl'));
  });

  it('blocks the body until inner hardware is seated', () => {
    const blocked = canPlace('body', ['chassis', 'rack']);
    assert.equal(blocked.ok, false);
  });

  it('rejects a drop onto the wrong port and keeps the tray unchanged', () => {
    const installed = installedFromStep(10);
    const result = tryPlace('rack', 'chassis.kingpin-l', installed);
    assert.equal(result.ok, false);
    assert.match(result.hint ?? '', /different part/);
    assert.deepEqual(result.installed, installed);
  });

  it('snaps the rack onto the open guide', () => {
    const installed = installedFromStep(10);
    const result = tryPlace('rack', 'chassis.rack-guide', installed);
    assert.equal(result.ok, true);
    assert.ok(result.installed.includes('rack'));
  });

  it('marks the kit complete only after every instance', () => {
    assert.equal(allInstalled(ALL_INSTANCE_IDS.slice(0, 40)), false);
    assert.equal(allInstalled([...ALL_INSTANCE_IDS]), true);
  });

  it('keeps zero Manual references in the live UI sources', () => {
    const files = ['src/ui/controls.ts', 'src/main.ts', 'index.html'];
    for (const file of files) {
      const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
      assert.equal(/manual-toggle|manual-sheet|Studio Manual|openManual/.test(text), false, file);
    }
  });

  it('gives every one of the 22 steps a non-empty one-sentence caption', () => {
    assert.equal(CAR_LESSON.length, 22);
    for (const step of CAR_LESSON) {
      assert.ok(step.caption.trim().length > 12, `step ${step.n} caption`);
      const sentences = (step.caption.match(/[.!?]/g) ?? []).length;
      assert.equal(sentences, step.n === 22 ? 2 : 1, `step ${step.n} sentence count`);
      assert.equal(/honest/i.test(step.caption), false, `step ${step.n} filler`);
    }
    assert.equal(stepCaption([]), CAR_LESSON[0]?.caption);
    assert.equal(stepCaption(['chassis']), CAR_LESSON[1]?.caption);
    assert.equal(CAR_LESSON[21]?.caption, "Hubcaps cover the wheel centers and finish the car. It's ready to drive.");
    assert.equal(stepCaption(installedFromStep(22)), CAR_LESSON[21]?.caption);
    assert.equal(buildWhisper(installedFromStep(22)), 'Your car is ready');
  });

  it('names the subsystem animation when a subsystem step is complete', () => {
    assert.equal(subsystemCompletedBy('susp-pins', ['susp-pins']), 'suspension');
    assert.equal(subsystemCompletedBy('bearings', ['bearings']), 'drivetrain');
    assert.equal(subsystemCompletedBy('steer-wheel', ['steer-wheel']), 'steering');
    assert.equal(subsystemCompletedBy('caliper-rr', ['caliper-fl', 'caliper-fr', 'caliper-rl', 'caliper-rr']), 'brakes');
    assert.equal(subsystemCompletedBy('hub-rr', ['hub-fl', 'hub-fr', 'hub-rl']), null);
    assert.equal(subsystemCompletedBy('hub-rr', ['hub-fl', 'hub-fr', 'hub-rl', 'hub-rr']), 'hero');
  });
});
