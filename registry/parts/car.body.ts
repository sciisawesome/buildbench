import type { PartPrimitive } from '../../src/framework/types';
import { chassisCenterY, chassisWidth, frontX, halfTrack, rackRestX, rearX, wheelRadius } from '../../src/engine/layout';
import type { ThreeSink } from '../../src/framework/sink-three';

/** The body's origin sits this far above the chassis center. */
const BODY_LIFT = 2;
const GUARD_HALF_ANGLE = 0.95;

/** An arc over the wheel, from the front lip to the back and round again. */
function mudguardOutline(inner: number, thickness: number): [number, number][] {
  const steps = 18;
  const arc = (radius: number, from: number, to: number): [number, number][] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = from + ((to - from) * i) / steps;
      return [Math.sin(angle) * radius, Math.cos(angle) * radius];
    });
  return [
    ...arc(inner + thickness, -GUARD_HALF_ANGLE, GUARD_HALF_ANGLE),
    ...arc(inner, GUARD_HALF_ANGLE, -GUARD_HALF_ANGLE),
  ];
}

export const roadsterBody: PartPrimitive = {
  id: 'car.body',
  name: 'Roadster body',
  category: 'structure',
  params: {},
  ports: [
    {
      id: 'cockpit',
      kind: 'drive-anchor',
      axis: [0, 1, 0],
      position: () => [-2, 10, 0],
    },
  ],
  mechanical: {
    massHint: 'medium',
    notes: 'An open-cockpit cutaway shell that leaves the drivetrain, suspension, and steering visible.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, -1, 0],
    supportsRequired: false,
  },
  draw(_p, ctx, sink) {
    const b = ctx.build;
    const width = chassisWidth(b) + 10;
    const hz = width / 2;
    const fx = frontX(b);
    const tailX = rearX(b) - 10;
    const bay = rackRestX(b) - 2;
    const hoodSink = sink as ThreeSink;
    const sideL = sink.box([bay - tailX - 8, 7.2, 3.2], [(bay + tailX) / 2 - 6, 6.6, -hz + 1.8]);
    const sideR = sink.box([bay - tailX - 8, 7.2, 3.2], [(bay + tailX) / 2 - 6, 6.6, hz - 1.8]);
    const tail = hoodSink.extrudeBeveled(
      [
        [tailX, 3.4],
        [tailX + 2, 8.8],
        [tailX + 10, 10.4],
        [tailX + 18, 8.2],
        [tailX + 20, 4.2],
        [tailX + 8, 3.2],
      ],
      width - 12,
    );
    const hood = hoodSink.extrudeBeveled(
      [
        [bay - 16, 6.6],
        [bay - 14, 12.2],
        [bay - 7, 13],
        [bay, 12],
        [bay + 1, 8],
        [bay - 6, 5.8],
        [bay - 14, 5.8],
      ],
      width - 14,
    );
    const railL = hoodSink.extrudeBeveled(
      [
        [bay - 2, 5.2],
        [fx + 2, 5.6],
        [fx + 8, 4.8],
        [fx + 6, 3.8],
        [bay, 4.2],
      ],
      4.2,
    );
    const railR = hoodSink.extrudeBeveled(
      [
        [bay - 2, 5.2],
        [fx + 2, 5.6],
        [fx + 8, 4.8],
        [fx + 6, 3.8],
        [bay, 4.2],
      ],
      4.2,
    );
    const railLObj = railL as { position?: { z: number } };
    const railRObj = railR as { position?: { z: number } };
    if (railLObj.position) railLObj.position.z = -hz + 3.2;
    if (railRObj.position) railRObj.position.z = hz - 3.2;
    // Mudguards sit over the wheels, clear of the tires at full steer and full spring travel.
    const guards = [fx, rearX(b)].flatMap((x) =>
      [-1, 1].map((side) => {
        const guard = hoodSink.extrudeBeveled(mudguardOutline(wheelRadius(b) + 4.6, 2.2), 8.6);
        (guard as { position: { set: (x: number, y: number, z: number) => void } }).position.set(
          x,
          wheelRadius(b) - chassisCenterY(b) - BODY_LIFT,
          side * (halfTrack(b) - 0.6),
        );
        return guard;
      }),
    );
    return { root: sink.union([sideL, sideR, tail, hood, railL, railR, ...guards]) };
  },
};
