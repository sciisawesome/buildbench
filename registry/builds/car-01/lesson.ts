import type { AssemblyStep } from '../../../src/framework/types';

export const CAR_LESSON: readonly AssemblyStep[] = [
  { n: 1, title: 'Chassis floor', add: ['chassis'], instruction: 'Lay the floor plate.', takeaway: 'The chassis sets wheelbase and track.' },
  { n: 2, title: 'Steering rack', add: ['rack'], instruction: 'Slide the rack in while the nose is open.', takeaway: 'The rack slides straight.' },
  { n: 3, title: 'Steering pinion', add: ['steer-pinion'], instruction: 'Mesh the pinion with the rack.', takeaway: 'Pinion rotation walks the rack.' },
  { n: 4, title: 'Brass end-caps', add: ['caps'], instruction: 'Cap both rack ends.', takeaway: 'End-caps keep the rack captured.' },
  { n: 5, title: 'Retaining pins', add: ['pins'], instruction: 'Seat the inner pins.', takeaway: 'Pins lock the rack hardware.' },
  { n: 6, title: 'Left tie-rod', add: ['link-l'], instruction: 'Pin the left tie-rod.', takeaway: 'The link joins rack to knuckle.' },
  { n: 7, title: 'Right tie-rod', add: ['link-r'], instruction: 'Pin the right tie-rod.', takeaway: 'The link joins rack to knuckle.' },
  { n: 8, title: 'Left kingpin', add: ['kingpin-l'], instruction: 'Stand the left kingpin.', takeaway: 'Front wheels steer around kingpins.' },
  { n: 9, title: 'Right kingpin', add: ['kingpin-r'], instruction: 'Stand the right kingpin.', takeaway: 'Front wheels steer around kingpins.' },
  { n: 10, title: 'Left knuckle', add: ['knuckle-l'], instruction: 'Hang the left knuckle.', takeaway: 'The knuckle carries the stub axle.' },
  { n: 11, title: 'Right knuckle', add: ['knuckle-r'], instruction: 'Hang the right knuckle.', takeaway: 'The knuckle carries the stub axle.' },
  { n: 12, title: 'Steering column', add: ['column'], instruction: 'Stand the column on the pinion.', takeaway: 'The column carries cockpit steering.' },
  { n: 13, title: 'Rear axle', add: ['rear-axle'], instruction: 'Drop the rear axle into the mounts.', takeaway: 'Rear wheels spin on a fixed shaft.' },
  { n: 14, title: 'Roadster body', add: ['body'], instruction: 'Lower the open-cockpit shell.', takeaway: 'The nose stays open over the linkage.' },
  { n: 15, title: 'Cockpit wheel', add: ['steer-wheel'], instruction: 'Seat the tilted brass wheel.', takeaway: 'The cockpit wheel turns the column.' },
  { n: 16, title: 'Seat bolster', add: ['seat'], instruction: 'Drop the seat into the cockpit.', takeaway: 'The driver sits in the open well.' },
  { n: 17, title: 'Front-left wheel', add: ['wheel-fl'], instruction: 'Snap the front-left wheel on last.', takeaway: 'Wheels go on after the inner hardware.' },
  { n: 18, title: 'Front-right wheel', add: ['wheel-fr'], instruction: 'Snap the front-right wheel on last.', takeaway: 'Wheels go on after the inner hardware.' },
  { n: 19, title: 'Rear-left wheel', add: ['wheel-rl'], instruction: 'Snap the rear-left wheel on last.', takeaway: 'Wheels go on after the inner hardware.' },
  { n: 20, title: 'Rear-right wheel', add: ['wheel-rr'], instruction: 'Snap the rear-right wheel on last.', takeaway: 'The roadster is ready for the desk.' },
];
