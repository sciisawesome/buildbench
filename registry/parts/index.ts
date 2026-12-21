import { chassis } from './car.chassis';
import { rearAxle } from './car.rear-axle';
import { wheelChunky } from './car.wheel-chunky';
import { steeringKnuckle } from './car.steering-knuckle';
import { kingpin } from './car.kingpin';
import { steeringRack } from './car.rack';
import { tieLink } from './car.tie-link';
import { rackCaps } from './car.rack-caps';
import { retainerPins } from './car.retainer-pins';
import { steeringPinion, steeringColumn } from './car.steering-column';
import { roadsterBody } from './car.body';
import { cockpitWheel } from './car.steer-wheel';
import { seatBolster } from './car.seat';
import type { PartPrimitive } from '../../src/framework/types';

export const PARTS: readonly PartPrimitive[] = [
  chassis,
  rearAxle,
  wheelChunky,
  steeringKnuckle,
  kingpin,
  steeringRack,
  tieLink,
  rackCaps,
  retainerPins,
  steeringPinion,
  steeringColumn,
  roadsterBody,
  cockpitWheel,
  seatBolster,
];

export {
  chassis,
  rearAxle,
  wheelChunky,
  steeringKnuckle,
  kingpin,
  steeringRack,
  tieLink,
  rackCaps,
  retainerPins,
  steeringPinion,
  steeringColumn,
  roadsterBody,
  cockpitWheel,
  seatBolster,
};
