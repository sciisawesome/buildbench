import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clickInstalledPart } from './inspect';

describe('click-to-inspect', () => {
  it('selects an installed part without removing it', () => {
    const installed = ['chassis', 'rear-axle', 'wheel-rl'] as const;
    const result = clickInstalledPart(installed, 'rear-axle');
    assert.equal(result.inspected, 'rear-axle');
    assert.equal(result.removed, false);
    assert.deepEqual(result.installed, ['chassis', 'rear-axle', 'wheel-rl']);
  });
});
