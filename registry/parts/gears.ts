export function spurGearPoints(
  teeth: number,
  module: number,
): Array<readonly [number, number]> {
  const pitch = (module * teeth) / 2;
  const outer = pitch + module;
  const root = Math.max(1.15, pitch - 1.2 * module);
  const pts: Array<readonly [number, number]> = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    pts.push(polar(a0 + step * 0.04, root));
    pts.push(polar(a0 + step * 0.2, root));
    pts.push(polar(a0 + step * 0.34, outer));
    pts.push(polar(a0 + step * 0.66, outer));
    pts.push(polar(a0 + step * 0.8, root));
    pts.push(polar(a0 + step * 0.96, root));
  }
  return pts;
}

export function rackOutline(
  length: number,
  barHalf: number,
  module: number,
  toothDepth: number,
): Array<readonly [number, number]> {
  const pitch = Math.PI * module;
  const teeth = Math.max(6, Math.floor((length - 10) / pitch));
  const span = teeth * pitch;
  const z0 = -span / 2;
  const pts: Array<readonly [number, number]> = [
    [-barHalf, -length / 2],
    [barHalf, -length / 2],
    [barHalf, z0],
  ];
  for (let i = 0; i < teeth; i += 1) {
    const z = z0 + i * pitch;
    pts.push([barHalf, z + pitch * 0.18]);
    pts.push([barHalf + toothDepth, z + pitch * 0.34]);
    pts.push([barHalf + toothDepth, z + pitch * 0.66]);
    pts.push([barHalf, z + pitch * 0.82]);
  }
  pts.push([barHalf, length / 2]);
  pts.push([-barHalf, length / 2]);
  return pts;
}

function polar(angle: number, radius: number): readonly [number, number] {
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}
