import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { CAR_LESSON } from '../../registry/builds/car-01/lesson';
import {
  ALL_INSTANCE_IDS,
  allInstalled,
  canPlace,
  installedFromStep,
  nextOpenPart,
  stepCaption,
  stepFromInstalled,
  subsystemCompletedBy,
  tryPlace,
} from './build-flow';

describe('interactive build flow', () => {
  it('starts empty and advances the 20-step inside-out lesson', () => {
    assert.equal(ALL_INSTANCE_IDS.length, 20);
    assert.equal(stepFromInstalled([]), 1);
    assert.equal(stepFromInstalled(['chassis']), 2);
    assert.deepEqual(installedFromStep(1), ['chassis']);
    assert.equal(installedFromStep(20).length, ALL_INSTANCE_IDS.length);
    assert.equal(nextOpenPart([]), 'chassis');
    assert.equal(ALL_INSTANCE_IDS.at(-4), 'wheel-fl');
    assert.equal(ALL_INSTANCE_IDS.at(-1), 'wheel-rr');
  });

  it('seats inner rack hardware before the body and wheels', () => {
    const order = [...ALL_INSTANCE_IDS];
    assert.ok(order.indexOf('rack') < order.indexOf('body'));
    assert.ok(order.indexOf('caps') < order.indexOf('body'));
    assert.ok(order.indexOf('pins') < order.indexOf('body'));
    assert.ok(order.indexOf('link-l') < order.indexOf('body'));
    assert.ok(order.indexOf('body') < order.indexOf('wheel-fl'));
    assert.ok(order.indexOf('steer-wheel') < order.indexOf('wheel-rl'));
  });

  it('blocks the body until inner hardware is seated', () => {
    const blocked = canPlace('body', ['chassis', 'rack']);
    assert.equal(blocked.ok, false);
  });

  it('rejects a drop onto the wrong port and keeps the tray unchanged', () => {
    const installed = ['chassis'];
    const result = tryPlace('rack', 'chassis.kingpin-l', installed);
    assert.equal(result.ok, false);
    assert.match(result.hint ?? '', /different part/);
    assert.deepEqual(result.installed, ['chassis']);
  });

  it('snaps the rack onto the open guide', () => {
    const result = tryPlace('rack', 'chassis.rack-guide', ['chassis']);
    assert.equal(result.ok, true);
    assert.ok(result.installed.includes('rack'));
  });

  it('marks the kit complete only after all 20 parts', () => {
    assert.equal(allInstalled(ALL_INSTANCE_IDS.slice(0, 19)), false);
    assert.equal(allInstalled([...ALL_INSTANCE_IDS]), true);
  });

  it('keeps zero Manual references in the live UI sources', () => {
    const files = ['src/ui/controls.ts', 'src/main.ts', 'index.html'];
    for (const file of files) {
      const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
      assert.equal(/manual-toggle|manual-sheet|Studio Manual|openManual/.test(text), false, file);
    }
  });

  it('gives every one of the 20 steps a non-empty one-sentence caption', () => {
    assert.equal(CAR_LESSON.length, 20);
    for (const step of CAR_LESSON) {
      assert.ok(step.caption.trim().length > 12, `step ${step.n} caption`);
      assert.equal((step.caption.match(/[.!?]/g) ?? []).length, 1, `step ${step.n} sentence count`);
      assert.equal(/honest/i.test(step.caption), false, `step ${step.n} filler`);
    }
    assert.equal(stepCaption([]), CAR_LESSON[0]?.caption);
    assert.equal(stepCaption(['chassis']), CAR_LESSON[1]?.caption);
  });

  it('names the subsystem animation when rack, linkage, column, or wheels finish', () => {
    assert.equal(subsystemCompletedBy('steer-pinion', ['chassis', 'rack', 'steer-pinion']), 'rack-pinion');
    assert.equal(
      subsystemCompletedBy('knuckle-r', ['link-l', 'link-r', 'knuckle-l', 'knuckle-r']),
      'steering-linkage',
    );
    assert.equal(subsystemCompletedBy('steer-wheel', ['column', 'steer-wheel']), 'steering-column');
    assert.equal(
      subsystemCompletedBy('wheel-rr', ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr']),
      'wheels',
    );
  });
});
