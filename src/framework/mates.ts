import type { PortKind } from './types';

/** Compatible port pairings. Order is undirected. */
export const MATE_RULES: ReadonlyArray<readonly [PortKind, PortKind]> = [
  ['axle-journal', 'axle-bearing'],
  ['axle-wheel-seat', 'wheel-hub'],
  ['kingpin-pin', 'kingpin-socket'],
  ['steer-arm-pin', 'tie-rod-end'],
  ['drive-anchor', 'drive-anchor'],
];

export function portsMate(a: PortKind, b: PortKind): boolean {
  return MATE_RULES.some(
    ([left, right]) => (left === a && right === b) || (left === b && right === a),
  );
}

export const PORT_KINDS: readonly PortKind[] = [
  'axle-bearing',
  'axle-journal',
  'wheel-hub',
  'axle-wheel-seat',
  'kingpin-socket',
  'kingpin-pin',
  'steer-arm-pin',
  'tie-rod-end',
  'drive-anchor',
];
