import { chassis } from './car.chassis';
import { rearAxle } from './car.rear-axle';
import { wheelSpoked } from './car.wheel-spoked';
import { steeringKnuckle } from './car.steering-knuckle';
import { kingpin } from './car.kingpin';
import { steeringRack } from './car.rack';
import { tieLink } from './car.tie-link';
import { retainerClip } from './car.retainer-clip';
import { steeringPinion } from './car.steering-column';
import type { PartPrimitive } from '../../src/framework/types';

export const PARTS: readonly PartPrimitive[] = [
  chassis,
  rearAxle,
  wheelSpoked,
  steeringKnuckle,
  kingpin,
  steeringRack,
  tieLink,
  retainerClip,
  steeringPinion,
];

export {
  chassis,
  rearAxle,
  wheelSpoked,
  steeringKnuckle,
  kingpin,
  steeringRack,
  tieLink,
  retainerClip,
  steeringPinion,
};
