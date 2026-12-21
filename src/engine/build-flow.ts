import { CAR_LESSON } from '../../registry/builds/car-01/lesson';

export const ALL_INSTANCE_IDS = [
  'chassis',
  'rack',
  'steer-pinion',
  'caps',
  'pins',
  'link-l',
  'link-r',
  'kingpin-l',
  'kingpin-r',
  'knuckle-l',
  'knuckle-r',
  'column',
  'rear-axle',
  'body',
  'steer-wheel',
  'seat',
  'wheel-fl',
  'wheel-fr',
  'wheel-rl',
  'wheel-rr',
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
  { id: 'rack', label: 'Rack', instances: ['rack'] },
  { id: 'steer', label: 'Pinion', instances: ['steer-pinion'] },
  { id: 'caps', label: 'End caps', instances: ['caps'] },
  { id: 'pins', label: 'Pins', instances: ['pins'] },
  { id: 'links', label: 'Tie-rods', instances: ['link-l', 'link-r'] },
  { id: 'kingpins', label: 'Kingpins', instances: ['kingpin-l', 'kingpin-r'] },
  { id: 'knuckles', label: 'Knuckles', instances: ['knuckle-l', 'knuckle-r'] },
  { id: 'column', label: 'Column', instances: ['column'] },
  { id: 'axle', label: 'Rear axle', instances: ['rear-axle'] },
  { id: 'body', label: 'Body', instances: ['body'] },
  { id: 'wheel', label: 'Wheel', instances: ['steer-wheel'] },
  { id: 'seat', label: 'Seat', instances: ['seat'] },
  { id: 'wheels', label: 'Wheels', instances: ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'] },
];

const REQUIRES: Record<InstanceId, readonly InstanceId[]> = {
  chassis: [],
  rack: ['chassis'],
  'steer-pinion': ['chassis', 'rack'],
  caps: ['rack'],
  pins: ['rack', 'caps'],
  'link-l': ['rack', 'pins'],
  'link-r': ['rack', 'pins'],
  'kingpin-l': ['chassis'],
  'kingpin-r': ['chassis'],
  'knuckle-l': ['kingpin-l', 'link-l'],
  'knuckle-r': ['kingpin-r', 'link-r'],
  column: ['steer-pinion'],
  'rear-axle': ['chassis'],
  body: ['chassis', 'rack', 'steer-pinion', 'caps', 'pins', 'link-l', 'link-r', 'kingpin-l', 'kingpin-r', 'knuckle-l', 'knuckle-r', 'column', 'rear-axle'],
  'steer-wheel': ['body', 'column'],
  seat: ['body'],
  'wheel-fl': ['knuckle-l', 'body'],
  'wheel-fr': ['knuckle-r', 'body'],
  'wheel-rl': ['rear-axle', 'body'],
  'wheel-rr': ['rear-axle', 'body'],
};

const HINTS: Record<InstanceId, string> = {
  chassis: 'Lay the chassis floor first. Every later part seats on its mounts.',
  rack: 'Seat the rack while the front nose is still open.',
  'steer-pinion': 'Drop the pinion onto the rack while the nose is still open.',
  caps: 'Press both brass end-caps onto the rack ends before the body arrives.',
  pins: 'Seat the inner retaining pins while the rack ends are still exposed.',
  'link-l': 'Pin the left tie-rod to the rack while the front is still open.',
  'link-r': 'Pin the right tie-rod to the rack while the front is still open.',
  'kingpin-l': 'Stand the left kingpin in the front boss.',
  'kingpin-r': 'Stand the right kingpin in the front boss.',
  'knuckle-l': 'Hang the left knuckle on its kingpin and tie-rod.',
  'knuckle-r': 'Hang the right knuckle on its kingpin and tie-rod.',
  column: 'Stand the steering column on the pinion.',
  'rear-axle': 'Drop the rear axle into the rear mounts.',
  body: 'Lower the roadster shell after the inner hardware is seated.',
  'steer-wheel': 'Seat the cockpit steering wheel on the column.',
  seat: 'Drop the seat bolster into the open cockpit.',
  'wheel-fl': 'Snap the front-left wheel on last so it never hides the linkage.',
  'wheel-fr': 'Snap the front-right wheel on last so it never hides the linkage.',
  'wheel-rl': 'Snap the rear-left wheel on last.',
  'wheel-rr': 'Snap the rear-right wheel on last.',
};

const TARGETS: Record<InstanceId, readonly MountTarget[]> = {
  chassis: [{ id: 'workbench', instance: 'workbench', port: 'pad', label: 'Workbench pad' }],
  rack: [{ id: 'chassis.rack-guide', instance: 'chassis', port: 'rack-guide', label: 'Rack guide channel' }],
  'steer-pinion': [{ id: 'chassis.steer-mount', instance: 'chassis', port: 'steer-mount', label: 'Pinion boss' }],
  caps: [{ id: 'rack.end-l', instance: 'rack', port: 'end-l', label: 'Rack end-caps' }],
  pins: [{ id: 'rack.end-r', instance: 'rack', port: 'end-r', label: 'Retaining pins' }],
  'link-l': [
    { id: 'rack.end-l', instance: 'rack', port: 'end-l', label: 'Left rack pin' },
    { id: 'knuckle-l.arm-pin', instance: 'knuckle-l', port: 'arm-pin', label: 'Left steering-arm pin' },
  ],
  'link-r': [
    { id: 'rack.end-r', instance: 'rack', port: 'end-r', label: 'Right rack pin' },
    { id: 'knuckle-r.arm-pin', instance: 'knuckle-r', port: 'arm-pin', label: 'Right steering-arm pin' },
  ],
  'kingpin-l': [{ id: 'chassis.kingpin-l', instance: 'chassis', port: 'kingpin-l', label: 'Left kingpin boss' }],
  'kingpin-r': [{ id: 'chassis.kingpin-r', instance: 'chassis', port: 'kingpin-r', label: 'Right kingpin boss' }],
  'knuckle-l': [{ id: 'kingpin-l.pin', instance: 'kingpin-l', port: 'pin', label: 'Left kingpin' }],
  'knuckle-r': [{ id: 'kingpin-r.pin', instance: 'kingpin-r', port: 'pin', label: 'Right kingpin' }],
  column: [{ id: 'steer-pinion.pinion', instance: 'steer-pinion', port: 'pinion', label: 'Pinion shaft' }],
  'rear-axle': [
    { id: 'chassis.rear-bearing-l', instance: 'chassis', port: 'rear-bearing-l', label: 'Left rear journal' },
    { id: 'chassis.rear-bearing-r', instance: 'chassis', port: 'rear-bearing-r', label: 'Right rear journal' },
  ],
  body: [{ id: 'chassis.deck', instance: 'chassis', port: 'deck', label: 'Chassis deck' }],
  'steer-wheel': [{ id: 'column.wheel', instance: 'column', port: 'wheel', label: 'Column head' }],
  seat: [{ id: 'body.cockpit', instance: 'body', port: 'cockpit', label: 'Cockpit well' }],
  'wheel-fl': [{ id: 'knuckle-l.stub', instance: 'knuckle-l', port: 'stub', label: 'Left knuckle stub' }],
  'wheel-fr': [{ id: 'knuckle-r.stub', instance: 'knuckle-r', port: 'stub', label: 'Right knuckle stub' }],
  'wheel-rl': [{ id: 'rear-axle.seat-l', instance: 'rear-axle', port: 'seat-l', label: 'Left rear axle seat' }],
  'wheel-rr': [{ id: 'rear-axle.seat-r', instance: 'rear-axle', port: 'seat-r', label: 'Right rear axle seat' }],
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
  if (step >= ALL_INSTANCE_IDS.length) return [...ALL_INSTANCE_IDS];
  return uniqueInstalled(installed);
}

export function stepFromInstalled(installed: readonly string[]): number {
  const have = new Set(installed);
  for (const lesson of CAR_LESSON) {
    if (lesson.add.some((id) => !have.has(id))) return lesson.n;
  }
  return ALL_INSTANCE_IDS.length;
}

export function remainingInGroup(group: TrayGroup, installed: readonly string[]): InstanceId[] {
  const have = new Set(installed);
  return group.instances.filter((id) => !have.has(id));
}

export function nextInGroup(group: TrayGroup, installed: readonly string[]): InstanceId | null {
  return remainingInGroup(group, installed)[0] ?? null;
}

export function nextOpenPart(installed: readonly string[]): InstanceId | null {
  const have = new Set(installed);
  return ALL_INSTANCE_IDS.find((id) => !have.has(id)) ?? null;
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
      return 'Chassis floor';
    case 'rack':
      return 'Steering rack';
    case 'steer-pinion':
      return 'Steering pinion';
    case 'caps':
      return 'Brass end-caps';
    case 'pins':
      return 'Retaining pins';
    case 'link-l':
      return 'Brass tie-rod (L)';
    case 'link-r':
      return 'Brass tie-rod (R)';
    case 'kingpin-l':
      return 'Left kingpin';
    case 'kingpin-r':
      return 'Right kingpin';
    case 'knuckle-l':
      return 'Left knuckle';
    case 'knuckle-r':
      return 'Right knuckle';
    case 'column':
      return 'Steering column';
    case 'rear-axle':
      return 'Rear axle';
    case 'body':
      return 'Roadster body';
    case 'steer-wheel':
      return 'Cockpit wheel';
    case 'seat':
      return 'Seat bolster';
    case 'wheel-fl':
      return 'Front-left wheel';
    case 'wheel-fr':
      return 'Front-right wheel';
    case 'wheel-rl':
      return 'Rear-left wheel';
    case 'wheel-rr':
      return 'Rear-right wheel';
  }
}

export function buildWhisper(installed: readonly string[]): string {
  const next = nextOpenPart(installed);
  const n = Math.min(ALL_INSTANCE_IDS.length, installed.length + (next ? 1 : 0));
  if (!next) return `${ALL_INSTANCE_IDS.length} / ${ALL_INSTANCE_IDS.length} · Roadster complete`;
  return `${n} / ${ALL_INSTANCE_IDS.length} · ${partLabel(next)}`;
}

export function currentLessonStep(installed: readonly string[]): (typeof CAR_LESSON)[number] | null {
  const next = nextOpenPart(installed);
  if (!next) return CAR_LESSON[CAR_LESSON.length - 1] ?? null;
  return CAR_LESSON.find((step) => step.add.includes(next)) ?? null;
}

export function stepCaption(installed: readonly string[]): string {
  return currentLessonStep(installed)?.caption ?? '';
}

export type SubsystemAnim = 'rack-pinion' | 'steering-linkage' | 'steering-column' | 'wheels';

export function subsystemCompletedBy(part: InstanceId, installed: readonly string[]): SubsystemAnim | null {
  const have = new Set(installed);
  if (part === 'steer-pinion' && have.has('rack') && have.has('steer-pinion')) return 'rack-pinion';
  if (
    (part === 'knuckle-l' || part === 'knuckle-r') &&
    have.has('link-l') &&
    have.has('link-r') &&
    have.has('knuckle-l') &&
    have.has('knuckle-r')
  ) {
    return 'steering-linkage';
  }
  if (part === 'steer-wheel' && have.has('column') && have.has('steer-wheel')) return 'steering-column';
  if (
    (part === 'wheel-fl' || part === 'wheel-fr' || part === 'wheel-rl' || part === 'wheel-rr') &&
    have.has('wheel-fl') &&
    have.has('wheel-fr') &&
    have.has('wheel-rl') &&
    have.has('wheel-rr')
  ) {
    return 'wheels';
  }
  return null;
}
