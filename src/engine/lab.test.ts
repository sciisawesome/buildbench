import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateLab, firstFailingPart, labThreshold } from './lab';

describe('destruction lab', () => {
  it('raises survival threshold with longer wheelbase and wider track', () => {
    const mild = labThreshold({ wheelbase: 80, trackWidth: 58, maxSteer: 30, wheelRadius: 18 });
    const stout = labThreshold({ wheelbase: 118, trackWidth: 88, maxSteer: 22, wheelRadius: 18 });
    assert.ok(stout > mild);
  });

  it('changes the first failing part when steering lock is extreme', () => {
    const locked = firstFailingPart(
      { rpm: 9000, wind: 0.4, ballast: 8 },
      { wheelbase: 90, trackWidth: 68, maxSteer: 40, wheelRadius: 18 },
    );
    const calm = firstFailingPart(
      { rpm: 11000, wind: 0.1, ballast: 4 },
      { wheelbase: 120, trackWidth: 88, maxSteer: 16, wheelRadius: 18 },
    );
    assert.equal(locked.name, 'Brass tie-rod');
    assert.notEqual(calm.name, locked.name);
  });

  it('fails from live RPM, wind, ballast, and tune rather than a constant', () => {
    const tune = { wheelbase: 90, trackWidth: 68, maxSteer: 30, wheelRadius: 18 };
    const quiet = evaluateLab({ rpm: 800, wind: 0.05, ballast: 1 }, tune);
    const pushed = evaluateLab({ rpm: 11800, wind: 0.92, ballast: 28 }, tune);
    assert.equal(quiet.failed, false);
    assert.equal(pushed.failed, true);
    assert.ok(pushed.threshold !== 8000);
    assert.ok(pushed.stress > quiet.stress);
  });
});
