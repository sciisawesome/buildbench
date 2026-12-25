import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_INSTANCE_IDS, allInstalled, canPlace, type InstanceId } from './build-flow';
import { BUILD_STEPS, cardsFor, currentStep, type CardId } from './build-steps';

/** Taps until the car is done, choosing a card with `choose`. Gives up after `limit` taps. */
function build(choose: (cards: CardId[], right: CardId, tap: number) => CardId, limit = 200): number {
  let installed: InstanceId[] = [];
  for (let tap = 1; tap <= limit; tap += 1) {
    const step = currentStep(installed)!;
    if (choose(cardsFor(step), step.card, tap) === step.card) installed = [...installed, ...step.parts];
    if (allInstalled(installed)) return tap;
  }
  return Infinity;
}

describe('ten-tap build', () => {
  it('takes ten taps for someone who looks', () => {
    assert.equal(build((_, right) => right), 10);
  });

  it('gets nowhere for someone who keeps tapping one spot', () => {
    for (const spot of [0, 1, 2]) assert.equal(build((cards) => cards[spot]!), Infinity);
  });

  it('takes about three times as long for someone who taps anywhere', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let total = 0;
    for (let i = 0; i < 400; i += 1) total += build((cards) => cards[Math.floor(random() * 3)]!, 1000);
    const average = total / 400;
    assert.ok(average > 25 && average < 35, `average ${average}`);
  });

  it('puts every part on once, and only where it can already attach', () => {
    let installed: InstanceId[] = [];
    for (const step of BUILD_STEPS) {
      for (const part of step.parts) {
        const placed = canPlace(part, installed);
        assert.equal(placed.ok, true, `${part}: ${placed.hint}`);
        assert.ok(!installed.includes(part), part);
        installed = placed.installed;
      }
      assert.ok(step.spots.every((id) => step.parts.includes(id)));
    }
    assert.equal(installed.length, ALL_INSTANCE_IDS.length);
  });

  it('offers three different cards, and never a car part that is already on', () => {
    const done = new Set<CardId>();
    BUILD_STEPS.forEach((step, i) => {
      const cards = cardsFor(step);
      assert.equal(new Set(cards).size, 3);
      assert.equal(cards[step.slot], step.card);
      for (const card of cards) assert.ok(!done.has(card), `${card} at step ${i + 1}`);
      assert.notEqual(step.slot, BUILD_STEPS[i - 1]?.slot);
      done.add(step.card);
    });
  });
});
