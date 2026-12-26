import type { InstanceId } from './build-flow';

/** Things in the tray that are not car parts at all. */
export type OddThing = 'potato' | 'broom';

/** Small moves that show what a finished step does. Nothing rolls before the car is complete. */
export type StepMove = 'suspension' | 'steering' | 'brakes';

export type CardId =
  | 'frame'
  | 'springs'
  | 'axles'
  | 'motor'
  | 'battery'
  | 'rod'
  | 'steering'
  | 'brakes'
  | 'body'
  | 'wheels'
  | OddThing;

export interface Card {
  label: string;
  /** What the picture shows, and what flies over when the card is tried in the wrong place. */
  looks: readonly (InstanceId | OddThing)[];
  /** Big things are tried once. Small ones are tried in every open spot. */
  big?: boolean;
}

export const CARDS: Record<CardId, Card> = {
  frame: { label: 'Frame', looks: ['chassis'], big: true },
  springs: { label: 'Springs', looks: ['susp-fl'] },
  axles: { label: 'Axles', looks: ['rear-axle'], big: true },
  motor: { label: 'Motor', looks: ['motor'] },
  battery: { label: 'Battery', looks: ['battery'] },
  rod: { label: 'Steering rod', looks: ['rack'] },
  steering: { label: 'Steering wheel', looks: ['steer-wheel'] },
  brakes: { label: 'Brakes', looks: ['rotor-fl', 'caliper-fl'] },
  body: { label: 'Body', looks: ['body'], big: true },
  wheels: { label: 'Wheels', looks: ['wheel-rr', 'hub-rr'] },
  potato: { label: 'Potato', looks: ['potato'] },
  broom: { label: 'Broom', looks: ['broom'], big: true },
};

export interface BuildStep {
  card: CardId;
  /** Everything that goes on with this one tap. */
  parts: readonly InstanceId[];
  /** Where a wrong card is tried. Each spot is a part that is still missing. */
  spots: readonly InstanceId[];
  /** The two other cards on offer. */
  others: readonly [CardId, CardId];
  /** Place of the right card, from the left. Never the same twice in a row, so tapping one spot gets nowhere. */
  slot: 0 | 1 | 2;
  move?: StepMove;
  /** The parts go under the frame, so the view drops down to show them. */
  low?: boolean;
  /** The place is mostly covered, so the gray shape shows through. */
  through?: boolean;
}

/** The whole build, from the ground up: ten taps, each one the shape that is missing on the car. */
export const BUILD_STEPS: readonly BuildStep[] = [
  { card: 'frame', parts: ['chassis', 'cradle'], spots: ['chassis'], others: ['potato', 'steering'], slot: 1 },
  {
    card: 'springs',
    parts: ['susp-rl', 'susp-rr', 'susp-fl', 'susp-fr', 'susp-pins'],
    spots: ['susp-rl', 'susp-rr', 'susp-fl', 'susp-fr'],
    others: ['wheels', 'battery'],
    slot: 2,
    move: 'suspension',
    low: true,
  },
  {
    card: 'axles',
    parts: ['rear-axle', 'bearings', 'kingpin-l', 'kingpin-r', 'knuckle-l', 'knuckle-r'],
    spots: ['rear-axle'],
    others: ['broom', 'body'],
    slot: 0,
    low: true,
  },
  { card: 'motor', parts: ['motor', 'driveshaft'], spots: ['motor'], others: ['wheels', 'potato'], slot: 1, low: true, through: true },
  { card: 'battery', parts: ['battery'], spots: ['battery'], others: ['potato', 'steering'], slot: 2 },
  {
    card: 'rod',
    parts: ['rack', 'caps', 'link-l', 'link-r'],
    spots: ['rack'],
    others: ['wheels', 'broom'],
    slot: 1,
  },
  {
    card: 'steering',
    parts: ['steer-pinion', 'column', 'steer-wheel'],
    spots: ['steer-wheel'],
    others: ['wheels', 'potato'],
    slot: 0,
    move: 'steering',
  },
  {
    card: 'brakes',
    parts: ['rotor-fl', 'rotor-fr', 'rotor-rl', 'rotor-rr', 'caliper-fl', 'caliper-fr', 'caliper-rl', 'caliper-rr'],
    spots: ['rotor-fl', 'rotor-fr', 'rotor-rl', 'rotor-rr'],
    others: ['body', 'potato'],
    slot: 2,
    move: 'brakes',
  },
  { card: 'body', parts: ['body'], spots: ['body'], others: ['wheels', 'broom'], slot: 0 },
  {
    card: 'wheels',
    parts: ['wheel-rl', 'wheel-rr', 'wheel-fl', 'wheel-fr', 'hub-fl', 'hub-fr', 'hub-rl', 'hub-rr'],
    spots: ['wheel-rl', 'wheel-rr', 'wheel-fl', 'wheel-fr'],
    others: ['potato', 'broom'],
    slot: 1,
  },
];

/** The first step with something missing, or null once the car is whole. */
export function currentStep(installed: readonly string[]): BuildStep | null {
  const have = new Set(installed);
  return BUILD_STEPS.find((step) => step.parts.some((id) => !have.has(id))) ?? null;
}

/** The three cards on offer, from left to right. */
export function cardsFor(step: BuildStep): CardId[] {
  const cards: CardId[] = [...step.others];
  cards.splice(step.slot, 0, step.card);
  return cards;
}

export function isCardId(id: string): id is CardId {
  return id in CARDS;
}
