import type * as THREE from 'three';
import type { PartPrimitive } from '../../src/framework/types';
import { COLUMN_TILT, chassisCenterY, chassisWidth, columnBase, frontX, halfTrack, rackRestX, rearX, wheelRadius } from '../../src/engine/layout';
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
    const width = chassisWidth(b) + 5;
    const hz = width / 2;
    const fx = frontX(b);
    const tailX = rearX(b) - 10;
    const bay = rackRestX(b) - 2;
    const hoodSink = sink as ThreeSink;
    // One panel each side: tall beside the cockpit, then a sweep down to the nose. It caps the frame rail.
    const front = fx + 10;
    const side: [number, number][] = [
      [tailX + 3, 3.2],
      [tailX + 3, 9.6],
      [tailX + 7, 9.6],
      [bay - 12, 9.6],
      [bay - 2, 9.6],
      [bay + 5, 6.8],
      [bay + 14, 6.8],
      [front - 3, 6.8],
      [front, 6.8],
      [front, 3.2],
      [front - 3, 3.2],
      [tailX + 7, 3.2],
    ];
    const sides = [-1, 1].map((direction) => {
      const panel = hoodSink.extrudeBeveled(side, 0.2);
      (panel as { position: { z: number } }).position.z = direction * (hz - 1.9);
      return panel;
    });
    const tail = hoodSink.extrudeBeveled(
      [
        [tailX, 3.4],
        [tailX + 2, 8.8],
        [tailX + 10, 10.4],
        [tailX + 18, 8.2],
        [tailX + 20, 4.2],
        [tailX + 8, 3.2],
      ],
      width - 9.6,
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
      width - 9.6,
    );
    // The column passes through a ring that the hood holds, so the wheel is carried by the car.
    const base = columnBase(b);
    const along = 9.5;
    const ring = hoodSink.tube(2.7, 1.6, 2.6, 'y');
    const arm = hoodSink.box([7, 2.2, 3]);
    const mount = hoodSink.union([ring, arm]) as THREE.Object3D;
    (arm as THREE.Object3D).position.x = -5.2;
    mount.rotation.z = COLUMN_TILT;
    mount.position.set(
      base[0] - Math.sin(COLUMN_TILT) * along,
      base[1] - chassisCenterY(b) - BODY_LIFT + Math.cos(COLUMN_TILT) * along,
      0,
    );
    // Mudguards sit over the wheels, clear of the tires at full steer and full spring travel.
    const guards = [fx, rearX(b)].flatMap((x) =>
      [-1, 1].map((side) => {
        const guard = hoodSink.extrudeBeveled(mudguardOutline(wheelRadius(b) + 4.6, 2.2), 10.6);
        (guard as { position: { set: (x: number, y: number, z: number) => void } }).position.set(
          x,
          wheelRadius(b) - chassisCenterY(b) - BODY_LIFT,
          side * (halfTrack(b) - 1.6),
        );
        return guard;
      }),
    );
    return { root: sink.union([...sides, tail, hood, mount, ...guards]) };
  },
};
