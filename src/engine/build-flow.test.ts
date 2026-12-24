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
  neededTrayGroup,
  nextOpenPart,
  readyGroupIds,
  stepCaption,
  stepFromInstalled,
  subsystemCompletedBy,
  trayCue,
  tryPlace,
  trySeatGroup,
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

  it('blocks the body until the rack and steering can no longer be covered', () => {
    const blocked = canPlace('body', ['chassis', 'rack']);
    assert.equal(blocked.ok, false);
    assert.match(blocked.hint ?? '', /rack and steering/);
  });

  it('lets a later tray group seat once its mounts exist, without waiting on the lesson order', () => {
    const afterFrame = trySeatGroup('chassis', []);
    assert.equal(afterFrame.ok, true);
    assert.deepEqual(afterFrame.installed, ['chassis']);
    const power = trySeatGroup('steer', ['chassis']);
    assert.equal(power.ok, true);
    assert.ok(power.installed.includes('battery'));
    const springs = canPlace('susp-rl', ['chassis']);
    assert.equal(springs.ok, true);
  });

  it('refuses a tray group that has nowhere to attach and names the missing mount', () => {
    const wheels = trySeatGroup('wheels', []);
    assert.equal(wheels.ok, false);
    assert.equal(wheels.hint, 'Wheels need Power first.');
    assert.equal(neededTrayGroup('wheels', []), 'steer');
    const knuckle = canPlace('knuckle-l', ['chassis']);
    assert.equal(knuckle.ok, false);
    assert.match(knuckle.hint ?? '', /kingpin/);
    const links = trySeatGroup('links', ['chassis', 'rack', 'caps']);
    assert.equal(links.ok, false);
    assert.equal(links.hint, 'Tie-rods need Knuckles first.');
  });

  it('keeps the 22 lesson steps as the tray seating units', () => {
    let installed: string[] = [];
    const taps = [
      'chassis',
      'chassis',
      'axle',
      'axle',
      'axle',
      'steer',
      'steer',
      'steer',
      'steer',
      'steer',
      'rack',
      'column',
      'kingpins',
      'knuckles',
      'links',
      'wheel',
      'caps',
      'caps',
      'seat',
      'body',
      'wheels',
      'wheels',
      'wheels',
    ];
    assert.equal(taps.length, 23);
    assert.equal(CAR_LESSON.length, 22);
    for (const group of taps) {
      const result = trySeatGroup(group, installed);
      assert.equal(result.ok, true, `${group} after ${installed.join(',')}`);
      installed = result.installed;
    }
    assert.equal(allInstalled(installed), true);
  });

  it('shows only the tray groups that can attach right now', () => {
    assert.deepEqual(readyGroupIds([]), ['chassis']);
    assert.equal(trayCue([]), '');
    assert.equal(trayCue([], 'chassis'), 'This is where it goes.');
    const afterFrame = trySeatGroup('chassis', []);
    const ready = readyGroupIds(afterFrame.installed);
    assert.ok(ready.includes('chassis'));
    assert.ok(ready.includes('axle'));
    assert.ok(ready.includes('steer'));
    assert.equal(ready.includes('wheels'), false);
    assert.equal(ready.includes('knuckles'), false);
    assert.equal(trayCue(installedFromStep(22)), '');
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
    assert.equal(buildWhisper([]), '');
    assert.equal(buildWhisper(['chassis']), '');
    assert.equal(buildWhisper(installedFromStep(22)), 'Your car is ready');
    assert.equal(/Step \d+ \/ 22/.test(buildWhisper([])), false);
    assert.equal(/Place /.test(trayCue([])), false);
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
