import type { AssemblyStep } from '../../../src/framework/types';

export const CAR_LESSON: readonly AssemblyStep[] = [
  {
    n: 1,
    title: 'Lay the chassis',
    add: ['chassis'],
    instruction:
      'Set the chassis on the assembly pad. It already carries the rear journals, kingpin bosses, vertical pinion boss, and captive rack guide.',
    tryThis: 'Open Tune and drag Wheelbase and Track width before any other part exists.',
    takeaway: 'The chassis sets wheelbase and track. Everything else mounts to its ports.',
  },
  {
    n: 2,
    title: 'Seat the rear axle',
    add: ['rear-axle'],
    instruction: 'Drop the rear axle into the two journal blocks. The shaft stays put; the wheels will spin on it.',
    tryThis: 'Orbit to the rear and find both journal blocks around the shaft.',
    takeaway: 'A journal bearing lets a wheel spin on a shaft.',
  },
  {
    n: 3,
    title: 'Fit the rear wheels',
    add: ['wheel-rl', 'wheel-rr', 'clip-1', 'clip-2'],
    instruction: 'Slide each grooved rear wheel flush onto its axle shoulder, then press an end cap on the shaft.',
    tryThis: 'Push the car through a turn and notice the inner and outer rear wheels can spin at different rates.',
    takeaway: 'Independent rear wheels follow different arc lengths in a turn.',
  },
  {
    n: 4,
    title: 'Stand the kingpins and knuckles',
    add: ['knuckle-l', 'knuckle-r', 'kingpin-l', 'kingpin-r', 'clip-5', 'clip-6'],
    instruction: 'Press a kingpin through each front boss, hang the knuckle, and cap the pin.',
    tryThis: 'Check that each kingpin head sits flush on the knuckle.',
    takeaway: 'Front wheels steer around vertical kingpins.',
  },
  {
    n: 5,
    title: 'Fit the front wheels',
    add: ['wheel-fl', 'wheel-fr', 'clip-3', 'clip-4'],
    instruction: 'Slide each grooved front wheel onto its knuckle stub and cap the stub.',
    tryThis: 'Steer and roll together. The front wheels point into the turn and still roll.',
    takeaway: 'Front wheels spin on the knuckle stubs while the knuckle pivots.',
  },
  {
    n: 6,
    title: 'Slide in the rack and links',
    add: ['rack', 'link-l', 'link-r'],
    instruction: 'Slide the toothed rack into the captive guide, then pin each tie-rod link to a rack pin and a knuckle arm pin.',
    tryThis: 'Steer to full lock and watch both links pivot without leaving their pins.',
    takeaway: 'Two articulated links let a straight-sliding rack swing the curved knuckle arcs.',
  },
  {
    n: 7,
    title: 'Drop in the steering pinion',
    add: ['steer-pinion'],
    instruction: 'Seat the vertical pinion knob in the front boss so its teeth mesh the rack at 90°.',
    tryThis: 'Press A or D and watch the knob, rack, links, and knuckles move as one chain.',
    takeaway: 'Rack-and-pinion turns knob rotation into straight rack travel.',
  },
  {
    n: 8,
    title: 'Push and coast',
    add: [],
    instruction: 'Press Drive. Tap or hold W to push, A or D to steer, and S to brake. The car coasts after the push.',
    tryThis: 'Push once, release, and watch the tire tracks keep drawing while the car slows.',
    takeaway: 'A push car stores the push as rolling motion and loses it to rolling resistance.',
  },
];
