import type { PartPrimitive } from '../../src/framework/types';
import { AXLE_RADIUS, HUB_RADIUS, SPOKE_COUNT, WHEEL_WIDTH } from '../../src/engine/layout';

function rotatedRect(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angle: number,
): Array<readonly [number, number]> {
  const hw = w / 2;
  const hh = h / 2;
  const corners: Array<readonly [number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return corners.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c] as const);
}

export const wheelSpoked: PartPrimitive = {
  id: 'car.wheel-spoked',
  name: 'Spoked wheel',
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
    notes: 'A circumferential groove seats a rubber band for desk grip. Each wheel spins on its own shaft.',
  },
  printSpec: {
    orientation: 'flat',
    bedFaceDown: [0, 0, -1],
    supportsRequired: false,
  },
  draw(p, ctx, sink) {
    const r = ctx.build.wheelRadius ?? 18;
    const width = p.width ?? WHEEL_WIDTH;
    const tyre = sink.tube(r, Math.max(HUB_RADIUS + 1.5, r - 3.2), width, 'z');
    const groove = sink.tube(r + 0.15, r - 1.15, 1.7, 'z');
    const wheelSink = sink as { setRole?: (role: string) => void };
    wheelSink.setRole?.('hub');
    const hub = sink.tube(HUB_RADIUS, AXLE_RADIUS + ctx.clearance + 0.15, width, 'z');
    wheelSink.setRole?.('bore');
    const bore = sink.tube(AXLE_RADIUS + ctx.clearance + 0.2, AXLE_RADIUS + ctx.clearance, width + 0.25, 'z');
    wheelSink.setRole?.('hub');
    const spokes = [];
    const innerRim = Math.max(HUB_RADIUS + 1.5, r - 3.2);
    const spokeOuter = innerRim + 0.5;
    const spokeInner = Math.max(1.2, HUB_RADIUS - 0.4);
    const spokeLen = spokeOuter - spokeInner;
    const spokeMid = (spokeOuter + spokeInner) / 2;
    for (let i = 0; i < SPOKE_COUNT; i += 1) {
      const angle = (i / SPOKE_COUNT) * Math.PI * 2;
      const cx = Math.cos(angle) * spokeMid;
      const cy = Math.sin(angle) * spokeMid;
      spokes.push(sink.extrudePolygon(rotatedRect(cx, cy, spokeLen, 1.7, angle), 1.8, 'z'));
    }
    wheelSink.setRole?.('wheel');
    return { root: sink.union([tyre, groove, hub, bore, ...spokes]) };
  },
};
