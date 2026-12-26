import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FULL_SLIDE, moveSlide, type Slide } from './thumb-steer';

const follow = (points: number[], from = 200): Slide => points.reduce(moveSlide, { middle: from, axis: 0 });

describe('steering with a thumb', () => {
  it('steers by how far the thumb is from the middle', () => {
    assert.equal(follow([200]).axis, 0);
    assert.equal(follow([200 + FULL_SLIDE / 2]).axis, 0.5);
    assert.equal(follow([40 - FULL_SLIDE / 2], 40).axis, -0.5);
  });

  it('steers for as long as a thumb stays pressed beside the middle', () => {
    assert.equal(follow([200 + FULL_SLIDE, 200 + FULL_SLIDE]).axis, 1);
    assert.equal(follow([200 - FULL_SLIDE / 2, 200 - FULL_SLIDE / 2]).axis, -0.5);
  });

  it('turns back at once after sliding too far', () => {
    assert.equal(follow([500]).axis, 1);
    assert.equal(follow([500, 500 - FULL_SLIDE]).axis, 0);
    assert.equal(follow([500, 500 - FULL_SLIDE * 2]).axis, -1);
  });
});
