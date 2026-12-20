import type { ParamValues, Quat, Vec3 } from '../framework/types';
import { axleY, wheelRadius } from './layout';
import { quatFromAxisAngle, quatIdentity } from './math';
import type { InstanceId } from './build-flow';

export function benchPose(id: InstanceId, b: ParamValues): { position: Vec3; rotation: Quat } {
  const r = wheelRadius(b);
  const matZ = -118;
  switch (id) {
    case 'chassis':
      return { position: [-8, 3, matZ], rotation: quatIdentity() };
    case 'rear-axle':
      return { position: [62, 4, matZ - 8], rotation: quatIdentity() };
    case 'wheel-rl':
      return { position: [-78, r, matZ + 28], rotation: quatIdentity() };
    case 'wheel-rr':
      return { position: [-52, r, matZ + 28], rotation: quatIdentity() };
    case 'wheel-fl':
      return { position: [-26, r, matZ + 28], rotation: quatIdentity() };
    case 'wheel-fr':
      return { position: [0, r, matZ + 28], rotation: quatIdentity() };
    case 'knuckle-l':
      return { position: [28, 8, matZ + 22], rotation: quatIdentity() };
    case 'knuckle-r':
      return { position: [48, 8, matZ + 22], rotation: quatIdentity() };
    case 'kingpin-l':
      return { position: [70, 8, matZ + 22], rotation: quatIdentity() };
    case 'kingpin-r':
      return { position: [82, 8, matZ + 22], rotation: quatIdentity() };
    case 'rack':
      return { position: [36, 5, matZ - 28], rotation: quatIdentity() };
    case 'link-l':
      return { position: [62, 5, matZ - 30], rotation: quatIdentity() };
    case 'link-r':
      return { position: [78, 5, matZ - 30], rotation: quatIdentity() };
    case 'steer-pinion':
      return { position: [96, 8, matZ - 8], rotation: quatIdentity() };
    case 'clip-1':
      return { position: [-78, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    case 'clip-2':
      return { position: [-66, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    case 'clip-3':
      return { position: [-54, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    case 'clip-4':
      return { position: [-42, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    case 'clip-5':
      return { position: [-30, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    case 'clip-6':
      return { position: [-18, 3, matZ - 22], rotation: quatFromAxisAngle([1, 0, 0], Math.PI / 2) };
    default:
      return { position: [0, axleY(b), matZ], rotation: quatIdentity() };
  }
}

export function seatSlideOffset(id: InstanceId): Vec3 {
  if (id === 'chassis') return [0, 10, 0];
  if (id === 'rear-axle') return [0, 12, 0];
  if (id.startsWith('wheel-r')) return [0, 0, id.endsWith('l') ? -16 : 16];
  if (id.startsWith('wheel-f')) return [0, 0, id.endsWith('l') ? -16 : 16];
  if (id.startsWith('kingpin')) return [0, 14, 0];
  if (id.startsWith('knuckle')) return [0, 12, 0];
  if (id.startsWith('clip')) return [0, 8, 0];
  if (id === 'rack') return [-10, 8, 0];
  if (id === 'link-l' || id === 'link-r') return [-8, 6, 0];
  if (id === 'steer-pinion') return [0, 14, 0];
  return [0, 10, 0];
}
