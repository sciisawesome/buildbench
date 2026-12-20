# Contributing a part or build

The kit is a static browser lab. Parts describe **what a piece is** and **how to draw it**. Builds list instances, mates, joints, checks, and guided steps.

Units are millimetres and degrees. `+Y` is up, `+X` is forward, `+Z` is the car's right.

## Add a wheel

```ts
// registry/parts/car.wheel-solid.ts
import type { PartPrimitive } from '../../src/framework/types';

export const solidWheel: PartPrimitive = {
  id: 'car.wheel-solid',
  name: 'Solid disc wheel',
  category: 'wheel',
  params: {
    width: { key: 'width', label: 'Wheel width', unit: 'mm', min: 6, max: 12, step: 0.5, default: 8 },
  },
  ports: [{
    id: 'hub', kind: 'wheel-hub', axis: [0, 0, 1],
    position: () => [0, 0, 0],
    fit: { role: 'hole', diameterParam: 'axleDiameter' },
  }],
  mechanical: { rotates: true, notes: 'Heavier look, same rolling maths as the spoked wheel.' },
  draw(p, ctx, sink) {
    const r = ctx.build.wheelRadius;
    const tyre = sink.cylinder(r, p.width, 'z');
    const hub = sink.cylinder(4, p.width + 1, 'z');
    return { root: sink.union([tyre, hub]) };
  },
};
```

Register it with one line in `registry/parts/index.ts`. Then run:

```bash
npm run verify:kits
```

That checks ids, param bounds, port kinds, mate rules, draw output, and the motion reference values.

## Phase 2 seam

`GeometrySink` is kernel-agnostic. Phase 1 draws with `ThreeSink`. Phase 2 can add a Manifold sink plus optional `exportMesh` / `printSpec` without rewriting parts or builds. Do not add STL/3MF export in Phase 1.

## Copy rules

Public lesson text stays in plain English. Do not put internal paths, private identifiers, or retired studio names in UI copy.
