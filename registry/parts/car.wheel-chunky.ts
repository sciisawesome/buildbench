import type { PartPrimitive } from '../../src/framework/types';
import type { ThreeSink } from '../../src/framework/sink-three';
import { AXLE_RADIUS, WHEEL_WIDTH } from '../../src/engine/layout';

export const wheelChunky: PartPrimitive = {
  id: 'car.wheel-chunky',
  name: 'Chunky wheel',
  category: 'wheel',
  params: {
    width: { key: 'width', label: 'Wheel width', unit: 'mm', min: 6, max: 12, step: 0.5, default: 8 },
  },
  ports: [
    {
      id: 'hub',
      kind: 'wheel-hub',
      axis: [0, 0, 1],
      position: () => [0, 0, 0],
      fit: { role: 'hole', diameterParam: 'axleDiameter' },
    },
  ],
  mechanical: {
    rotates: true,
    massHint: 'light',
    notes: 'A chunky rubber tire on a solid birch disk with a brass hubcap.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, 0, -1],
    supportsRequired: false,
  },
  draw(p, ctx, sink) {
    const r = ctx.build.wheelRadius ?? 18;
    const width = (p.width ?? WHEEL_WIDTH) + 2.4;
    const wheelSink = sink as { setRole?: (role: string) => void };
    wheelSink.setRole?.('wheel');
    const tyre = (sink as ThreeSink).tube(r + 0.2, Math.max(4.2, r - 5.4), width, 'z', undefined, 2.4);
    wheelSink.setRole?.('disc');
    const disk = sink.cylinder(Math.max(5.2, r - 4.2), width * 0.55, 'z');
    wheelSink.setRole?.('hub');
    const cap = sink.cylinder(3.6, 1.5, 'z', [0, 0, width / 2 - 0.2]);
    const capIn = sink.cylinder(3.6, 1.5, 'z', [0, 0, -width / 2 + 0.2]);
    wheelSink.setRole?.('bore');
    const bore = sink.tube(AXLE_RADIUS + ctx.clearance + 0.2, AXLE_RADIUS + ctx.clearance, width + 0.3, 'z');
    wheelSink.setRole?.('wheel');
    return { root: sink.union([tyre, disk, cap, capIn, bore]) };
  },
};
