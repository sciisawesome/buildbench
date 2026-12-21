import { partLabel, type InstanceId } from './build-flow';

const PURPOSE: Record<InstanceId, string> = {
  chassis: 'floor plate with front and rear axle mounts.',
  rack: 'slides straight in the open front channel.',
  'steer-pinion': 'meshes the rack while the nose is still open.',
  caps: 'brass end-caps that capture the rack ends.',
  pins: 'inner retaining pins seated before the body arrives.',
  'link-l': 'left brass tie-rod from rack pin to knuckle arm.',
  'link-r': 'right brass tie-rod from rack pin to knuckle arm.',
  'kingpin-l': 'vertical pivot for the left knuckle.',
  'kingpin-r': 'vertical pivot for the right knuckle.',
  'knuckle-l': 'left kingpin knuckle with stub axle.',
  'knuckle-r': 'right kingpin knuckle with stub axle.',
  column: 'steering column shaft from pinion to cockpit wheel.',
  'rear-axle': 'rear axle rod and hubs.',
  body: 'sculpted birch roadster shell with open cockpit and exposed nose linkage.',
  'steer-wheel': 'tilted brass cockpit steering wheel.',
  seat: 'seat bolster in the open cockpit.',
  'wheel-fl': 'chunky front-left wheel, snapped on last.',
  'wheel-fr': 'chunky front-right wheel, snapped on last.',
  'wheel-rl': 'chunky rear-left wheel, snapped on last.',
  'wheel-rr': 'chunky rear-right wheel, snapped on last.',
};

export function partReadout(id: InstanceId): string {
  return `${partLabel(id)} — ${PURPOSE[id]}`;
}
