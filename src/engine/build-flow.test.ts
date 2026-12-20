import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_INSTANCE_IDS,
  canPlace,
  installedFromStep,
  stepFromInstalled,
  tryPlace,
} from './build-flow';

describe('interactive build flow', () => {
  it('starts empty and advances the lesson as parts land', () => {
    assert.equal(stepFromInstalled([]), 1);
    assert.equal(stepFromInstalled(['chassis']), 2);
    assert.deepEqual(installedFromStep(1), ['chassis']);
    assert.equal(installedFromStep(8).length, ALL_INSTANCE_IDS.length);
  });

  it('blocks the tie rod until both knuckles are mounted', () => {
    const blocked = canPlace('link-l', ['chassis', 'kingpin-l', 'kingpin-r']);
    assert.equal(blocked.ok, false);
    assert.match(blocked.hint ?? '', /rack and left knuckle/);
  });

  it('rejects a drop onto the wrong port and keeps the tray unchanged', () => {
    const installed = ['chassis'];
    const result = tryPlace('rear-axle', 'chassis.kingpin-l', installed);
    assert.equal(result.ok, false);
    assert.match(result.hint ?? '', /different part/);
    assert.deepEqual(result.installed, ['chassis']);
  });

  it('snaps the rear axle onto a matching saddle', () => {
    const result = tryPlace('rear-axle', 'chassis.rear-bearing-l', ['chassis']);
    assert.equal(result.ok, true);
    assert.ok(result.installed.includes('rear-axle'));
  });
});
