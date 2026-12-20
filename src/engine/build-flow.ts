import { CAR_LESSON } from '../../registry/builds/car-01/lesson';

export const ALL_INSTANCE_IDS = [
  'chassis',
  'rear-axle',
  'wheel-rl',
  'wheel-rr',
  'wheel-fl',
  'wheel-fr',
  'knuckle-l',
  'knuckle-r',
  'kingpin-l',
  'kingpin-r',
  'rack',
  'link-l',
  'link-r',
  'steer-pinion',
  'clip-1',
  'clip-2',
  'clip-3',
  'clip-4',
  'clip-5',
  'clip-6',
] as const;

export type InstanceId = (typeof ALL_INSTANCE_IDS)[number];

export interface TrayGroup {
  id: string;
  label: string;
  instances: readonly InstanceId[];
}

export interface MountTarget {
  id: string;
  instance: string;
  port: string;
  label: string;
}

export interface PlaceResult {
  ok: boolean;
  hint: string | null;
  installed: InstanceId[];
}

export const TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'chassis', label: 'Chassis', instances: ['chassis'] },
  { id: 'axle', label: 'Rear axle', instances: ['rear-axle'] },
  { id: 'wheels', label: 'Grooved wheels', instances: ['wheel-rl', 'wheel-rr', 'wheel-fl', 'wheel-fr'] },
  { id: 'knuckles', label: 'Steering knuckles', instances: ['knuckle-l', 'knuckle-r'] },
  { id: 'kingpins', label: 'Kingpins', instances: ['kingpin-l', 'kingpin-r'] },
  { id: 'rack', label: 'Steering rack', instances: ['rack'] },
  { id: 'links', label: 'Tie-rod links', instances: ['link-l', 'link-r'] },
  { id: 'steer', label: 'Steering pinion', instances: ['steer-pinion'] },
  { id: 'caps', label: 'End caps', instances: ['clip-1', 'clip-2', 'clip-3', 'clip-4', 'clip-5', 'clip-6'] },
];

const REQUIRES: Record<InstanceId, readonly InstanceId[]> = {
  chassis: [],
  'rear-axle': ['chassis'],
  'wheel-rl': ['rear-axle'],
  'wheel-rr': ['rear-axle'],
  'clip-1': ['wheel-rl'],
  'clip-2': ['wheel-rr'],
  'kingpin-l': ['chassis'],
  'kingpin-r': ['chassis'],
  'knuckle-l': ['kingpin-l'],
  'knuckle-r': ['kingpin-r'],
  'wheel-fl': ['knuckle-l'],
  'wheel-fr': ['knuckle-r'],
  'clip-3': ['wheel-fl'],
  'clip-4': ['wheel-fr'],
  'clip-5': ['kingpin-l'],
  'clip-6': ['kingpin-r'],
  rack: ['chassis'],
  'link-l': ['rack', 'knuckle-l'],
  'link-r': ['rack', 'knuckle-r'],
  'steer-pinion': ['chassis', 'rack'],
};

const HINTS: Record<InstanceId, string> = {
  chassis: 'Lay the chassis on the bench first. Every other part mounts to its ports.',
  'rear-axle': 'Lay the chassis first so the rear axle has journal blocks to sit in.',
  'wheel-rl': 'Mount the rear axle first so the left rear wheel has a shaft to slide onto.',
  'wheel-rr': 'Mount the rear axle first so the right rear wheel has a shaft to slide onto.',
  'clip-1': 'Fit the left rear wheel first, then press the end cap flush on the shaft.',
  'clip-2': 'Fit the right rear wheel first, then press the end cap flush on the shaft.',
  'kingpin-l': 'Lay the chassis first so the left kingpin has a front boss to press into.',
  'kingpin-r': 'Lay the chassis first so the right kingpin has a front boss to press into.',
  'knuckle-l': 'Press the left kingpin through the chassis boss first so the knuckle has a vertical pivot.',
  'knuckle-r': 'Press the right kingpin through the chassis boss first so the knuckle has a vertical pivot.',
  'wheel-fl': 'Mount the left steering knuckle first so the front wheel has a stub axle to spin on.',
  'wheel-fr': 'Mount the right steering knuckle first so the front wheel has a stub axle to spin on.',
  'clip-3': 'Fit the left front wheel first, then press the end cap flush on the stub.',
  'clip-4': 'Fit the right front wheel first, then press the end cap flush on the stub.',
  'clip-5': 'Stand the left kingpin first, then cap it so the pin cannot walk out.',
  'clip-6': 'Stand the right kingpin first, then cap it so the pin cannot walk out.',
  rack: 'Lay the chassis first so the rack can slide into the captive guide channel.',
  'link-l': 'Seat the rack and left knuckle first so the left link has both pins.',
  'link-r': 'Seat the rack and right knuckle first so the right link has both pins.',
  'steer-pinion': 'Slide the rack into its guide first so the vertical pinion has teeth to mesh with.',
};

const TARGETS: Record<InstanceId, readonly MountTarget[]> = {
  chassis: [{ id: 'workbench', instance: 'workbench', port: 'pad', label: 'Workbench pad' }],
  'rear-axle': [
    { id: 'chassis.rear-bearing-l', instance: 'chassis', port: 'rear-bearing-l', label: 'Left rear journal' },
    { id: 'chassis.rear-bearing-r', instance: 'chassis', port: 'rear-bearing-r', label: 'Right rear journal' },
  ],
  'wheel-rl': [{ id: 'rear-axle.seat-l', instance: 'rear-axle', port: 'seat-l', label: 'Left rear axle seat' }],
  'wheel-rr': [{ id: 'rear-axle.seat-r', instance: 'rear-axle', port: 'seat-r', label: 'Right rear axle seat' }],
  'clip-1': [{ id: 'wheel-rl.hub', instance: 'wheel-rl', port: 'hub', label: 'Left rear hub' }],
  'clip-2': [{ id: 'wheel-rr.hub', instance: 'wheel-rr', port: 'hub', label: 'Right rear hub' }],
  'kingpin-l': [{ id: 'chassis.kingpin-l', instance: 'chassis', port: 'kingpin-l', label: 'Left kingpin boss' }],
  'kingpin-r': [{ id: 'chassis.kingpin-r', instance: 'chassis', port: 'kingpin-r', label: 'Right kingpin boss' }],
  'knuckle-l': [{ id: 'kingpin-l.pin', instance: 'kingpin-l', port: 'pin', label: 'Left kingpin' }],
  'knuckle-r': [{ id: 'kingpin-r.pin', instance: 'kingpin-r', port: 'pin', label: 'Right kingpin' }],
  'wheel-fl': [{ id: 'knuckle-l.stub', instance: 'knuckle-l', port: 'stub', label: 'Left knuckle stub' }],
  'wheel-fr': [{ id: 'knuckle-r.stub', instance: 'knuckle-r', port: 'stub', label: 'Right knuckle stub' }],
  'clip-3': [{ id: 'wheel-fl.hub', instance: 'wheel-fl', port: 'hub', label: 'Left front hub' }],
  'clip-4': [{ id: 'wheel-fr.hub', instance: 'wheel-fr', port: 'hub', label: 'Right front hub' }],
  'clip-5': [{ id: 'kingpin-l.pin', instance: 'kingpin-l', port: 'pin', label: 'Left kingpin head' }],
  'clip-6': [{ id: 'kingpin-r.pin', instance: 'kingpin-r', port: 'pin', label: 'Right kingpin head' }],
  rack: [{ id: 'chassis.rack-guide', instance: 'chassis', port: 'rack-guide', label: 'Rack guide channel' }],
  'link-l': [
    { id: 'rack.end-l', instance: 'rack', port: 'end-l', label: 'Left rack pin' },
    { id: 'knuckle-l.arm-pin', instance: 'knuckle-l', port: 'arm-pin', label: 'Left steering-arm pin' },
  ],
  'link-r': [
    { id: 'rack.end-r', instance: 'rack', port: 'end-r', label: 'Right rack pin' },
    { id: 'knuckle-r.arm-pin', instance: 'knuckle-r', port: 'arm-pin', label: 'Right steering-arm pin' },
  ],
  'steer-pinion': [{ id: 'chassis.steer-mount', instance: 'chassis', port: 'steer-mount', label: 'Pinion boss' }],
};

export function isInstanceId(value: string): value is InstanceId {
  return (ALL_INSTANCE_IDS as readonly string[]).includes(value);
}

export function uniqueInstalled(ids: readonly string[]): InstanceId[] {
  const seen = new Set<InstanceId>();
  for (const id of ids) {
    if (isInstanceId(id)) seen.add(id);
  }
  return ALL_INSTANCE_IDS.filter((id) => seen.has(id));
}

export function installedFromStep(step: number): InstanceId[] {
  const installed: InstanceId[] = [];
  for (const lesson of CAR_LESSON) {
    if (lesson.n <= step) {
      for (const id of lesson.add) {
        if (isInstanceId(id)) installed.push(id);
      }
    }
  }
  if (step >= 8) return [...ALL_INSTANCE_IDS];
  return uniqueInstalled(installed);
}

export function stepFromInstalled(installed: readonly string[]): number {
  const have = new Set(installed);
  for (const lesson of CAR_LESSON) {
    if (lesson.add.some((id) => !have.has(id))) return lesson.n;
  }
  return 8;
}

export function remainingInGroup(group: TrayGroup, installed: readonly string[]): InstanceId[] {
  const have = new Set(installed);
  return group.instances.filter((id) => !have.has(id));
}

export function nextInGroup(group: TrayGroup, installed: readonly string[]): InstanceId | null {
  return remainingInGroup(group, installed)[0] ?? null;
}

export function missingPrereqs(part: InstanceId, installed: readonly string[]): InstanceId[] {
  const have = new Set(installed);
  return REQUIRES[part].filter((id) => !have.has(id));
}

export function mountTargets(part: InstanceId): readonly MountTarget[] {
  return TARGETS[part];
}

export function canPlace(part: InstanceId, installed: readonly string[]): PlaceResult {
  if (installed.includes(part)) {
    return { ok: false, hint: 'That part is already on the car.', installed: uniqueInstalled(installed) };
  }
  const missing = missingPrereqs(part, installed);
  if (missing.length) {
    return { ok: false, hint: HINTS[part], installed: uniqueInstalled(installed) };
  }
  return { ok: true, hint: null, installed: uniqueInstalled([...installed, part]) };
}

export function tryPlace(part: string, targetId: string, installed: readonly string[]): PlaceResult {
  if (!isInstanceId(part)) {
    return { ok: false, hint: 'Pick a part from the tray first.', installed: uniqueInstalled(installed) };
  }
  const ready = canPlace(part, installed);
  if (!ready.ok) return ready;
  const targets = TARGETS[part];
  if (!targets.some((target) => target.id === targetId)) {
    return {
      ok: false,
      hint: 'That seat belongs to a different part. Slide this piece onto its matching boss, axle, or stub.',
      installed: uniqueInstalled(installed),
    };
  }
  return ready;
}

export function allInstalled(installed: readonly string[]): boolean {
  const have = new Set(installed);
  return ALL_INSTANCE_IDS.every((id) => have.has(id));
}

export function partLabel(id: InstanceId): string {
  switch (id) {
    case 'chassis':
      return 'Chassis deck';
    case 'rear-axle':
      return 'Rear axle';
    case 'wheel-rl':
      return 'Rear left wheel';
    case 'wheel-rr':
      return 'Rear right wheel';
    case 'wheel-fl':
      return 'Front left wheel';
    case 'wheel-fr':
      return 'Front right wheel';
    case 'knuckle-l':
      return 'Left steering knuckle';
    case 'knuckle-r':
      return 'Right steering knuckle';
    case 'kingpin-l':
      return 'Left kingpin';
    case 'kingpin-r':
      return 'Right kingpin';
    case 'rack':
      return 'Steering rack';
    case 'link-l':
      return 'Tie-rod link (L)';
    case 'link-r':
      return 'Tie-rod link (R)';
    case 'steer-pinion':
      return 'Steering pinion knob';
    default:
      return 'Shaft end cap';
  }
}
