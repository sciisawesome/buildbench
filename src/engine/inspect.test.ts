import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clickInstalledPart, removeInstalledPart } from './inspect';

describe('click-to-inspect', () => {
  it('selects an installed part without removing it', () => {
    const installed = ['chassis', 'rear-axle', 'wheel-rl'] as const;
    const result = clickInstalledPart(installed, 'rear-axle');
    assert.equal(result.inspected, 'rear-axle');
    assert.equal(result.removed, false);
    assert.deepEqual(result.installed, ['chassis', 'rear-axle', 'wheel-rl']);
  });

  it('removes a part only through the explicit Remove action', () => {
    const installed = ['chassis', 'rear-axle', 'wheel-rl'] as const;
    const inspected = clickInstalledPart(installed, 'wheel-rl');
    assert.equal(inspected.removed, false);
    const removed = removeInstalledPart(inspected.installed, 'wheel-rl');
    assert.equal(removed.removed, true);
    assert.equal(removed.installed.includes('wheel-rl'), false);
    assert.ok(removed.installed.includes('chassis'));
  });

  it('cascade-removes dependent wheels with the rear axle', () => {
    const installed = ['chassis', 'rear-axle', 'wheel-rl'] as const;
    const removed = removeInstalledPart(installed, 'rear-axle');
    assert.equal(removed.removed, true);
    assert.equal(removed.installed.includes('rear-axle'), false);
    assert.equal(removed.installed.includes('wheel-rl'), false);
  });

  it('leaves wheels and the seat on when the body is removed', () => {
    const installed = ['chassis', 'rear-axle', 'wheel-rl', 'seat', 'body'] as const;
    const removed = removeInstalledPart(installed, 'body');
    assert.equal(removed.removed, true);
    assert.equal(removed.installed.includes('body'), false);
    assert.equal(removed.installed.includes('wheel-rl'), true);
    assert.equal(removed.installed.includes('seat'), true);
  });
});
