import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stepFromInstalled } from '../engine/build-flow';
import {
  clampState,
  decodeState,
  defaultState,
  encodeState,
  loadFromHash,
  shareUrl,
  statesEqual,
} from './url';

describe('url state', () => {
  it('round-trips a remixed build', () => {
    const state = clampState({
      ...defaultState(),
      step: 8,
      a: ['chassis', 'rack', 'steer-pinion', 'caps', 'link-l', 'link-r', 'kingpin-l'],
      p: {
        wheelbase: 110,
        trackWidth: 74,
        wheelRadius: 20,
        axleClearance: 0.25,
        maxSteer: 28,
        ackermann: 0.4,
        pushImpulse: 1,
      },
      s: { steerInput: 12, rollScrub: 180 },
    });
    const encoded = encodeState(state);
    const decoded = decodeState(encoded);
    assert.equal(statesEqual(state, decoded), true);
    assert.equal(decoded.step, stepFromInstalled(state.a));
    assert.equal(decoded.p.wheelbase, 110);
    assert.equal(decoded.s.rollScrub, 180);
    assert.equal(decoded.a.includes('body'), false);
  });

  it('restores an older step-only payload as the matching assembled parts', () => {
    const legacy = {
      ...defaultState(),
      step: 3,
      a: undefined,
    };
    const encoded = encodeState(legacy as unknown as ReturnType<typeof defaultState>);
    const decoded = decodeState(encoded);
    assert.ok(decoded.a.includes('chassis'));
    assert.ok(decoded.a.includes('cradle'));
    assert.equal(decoded.a.includes('steer-pinion'), false);
  });

  it('clamps out-of-range values on load', () => {
    const encoded = encodeState({
      ...defaultState(),
      p: { ...defaultState().p, wheelbase: 999, trackWidth: 10 },
    });
    const decoded = decodeState(encoded);
    assert.equal(decoded.p.wheelbase, 120);
    assert.equal(decoded.p.trackWidth, 55);
  });

  it('falls back to defaults for a corrupt hash', () => {
    const loaded = loadFromHash('#v=1&b=%%%not-valid%%%');
    assert.equal(loaded.state.p.wheelbase, 90);
    assert.ok(loaded.notice);
    assert.equal(loaded.shared, false);
  });

  it('builds a BuildBench share URL', () => {
    const url = shareUrl(defaultState());
    assert.match(url, /^https:\/\/buildbench\.nightlab\.dev\/#v=1&b=/);
  });
});
