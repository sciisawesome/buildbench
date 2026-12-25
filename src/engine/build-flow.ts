import { CAR_LESSON } from '../../registry/builds/car-01/lesson';

export const ALL_INSTANCE_IDS = [
  'chassis',
  'cradle',
  'susp-rl',
  'susp-rr',
  'susp-fl',
  'susp-fr',
  'susp-pins',
  'battery',
  'motor',
  'driveshaft',
  'rear-axle',
  'bearings',
  'rack',
  'caps',
  'steer-pinion',
  'column',
  'link-l',
  'link-r',
  'kingpin-l',
  'kingpin-r',
  'knuckle-l',
  'knuckle-r',
  'steer-wheel',
  'rotor-fl',
  'rotor-fr',
  'rotor-rl',
  'rotor-rr',
  'caliper-fl',
  'caliper-fr',
  'caliper-rl',
  'caliper-rr',
  'body',
  'wheel-rl',
  'wheel-rr',
  'wheel-fl',
  'wheel-fr',
  'hub-fl',
  'hub-fr',
  'hub-rl',
  'hub-rr',
] as const;

export type InstanceId = (typeof ALL_INSTANCE_IDS)[number];

export interface PlaceResult {
  ok: boolean;
  hint: string | null;
  installed: InstanceId[];
}

const REQUIRES: Record<InstanceId, readonly InstanceId[]> = {
  chassis: [],
  cradle: ['chassis'],
  'susp-rl': ['chassis'],
  'susp-rr': ['chassis'],
  'susp-fl': ['chassis'],
  'susp-fr': ['chassis'],
  'susp-pins': ['susp-rl', 'susp-rr', 'susp-fl', 'susp-fr'],
  battery: ['chassis'],
  motor: ['chassis'],
  driveshaft: ['motor'],
  'rear-axle': ['chassis'],
  bearings: ['rear-axle'],
  rack: ['chassis'],
  caps: ['rack'],
  'steer-pinion': ['chassis', 'rack'],
  column: ['steer-pinion'],
  'link-l': ['rack', 'knuckle-l'],
  'link-r': ['rack', 'knuckle-r'],
  'kingpin-l': ['chassis'],
  'kingpin-r': ['chassis'],
  'knuckle-l': ['kingpin-l'],
  'knuckle-r': ['kingpin-r'],
  'steer-wheel': ['column'],
  'rotor-fl': ['knuckle-l'],
  'rotor-fr': ['knuckle-r'],
  'rotor-rl': ['rear-axle'],
  'rotor-rr': ['rear-axle'],
  'caliper-fl': ['rotor-fl'],
  'caliper-fr': ['rotor-fr'],
  'caliper-rl': ['rotor-rl'],
  'caliper-rr': ['rotor-rr'],
  body: ['chassis', 'rack', 'caps', 'steer-pinion', 'column', 'kingpin-l', 'kingpin-r', 'knuckle-l', 'knuckle-r', 'link-l', 'link-r'],
  'wheel-fl': ['knuckle-l'],
  'wheel-fr': ['knuckle-r'],
  'wheel-rl': ['rear-axle'],
  'wheel-rr': ['rear-axle'],
  'hub-fl': ['wheel-fl'],
  'hub-fr': ['wheel-fr'],
  'hub-rl': ['wheel-rl'],
  'hub-rr': ['wheel-rr'],
};

const OPEN_NOSE: ReadonlySet<InstanceId> = new Set(['rack', 'caps', 'steer-pinion']);

const BODY_COVERS: readonly InstanceId[] = [
  'rack',
  'caps',
  'steer-pinion',
  'column',
  'kingpin-l',
  'kingpin-r',
  'knuckle-l',
  'knuckle-r',
  'link-l',
  'link-r',
];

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

export function nextOpenPart(installed: readonly string[]): InstanceId | null {
  const have = new Set(installed);
  return ALL_INSTANCE_IDS.find((id) => !have.has(id)) ?? null;
}

export function missingPrereqs(part: InstanceId, installed: readonly string[]): InstanceId[] {
  const have = new Set(installed);
  return REQUIRES[part].filter((id) => !have.has(id));
}

export function attachHint(part: InstanceId, installed: readonly string[]): string {
  if (installed.includes(part)) return 'That part is already on the car.';
  if (OPEN_NOSE.has(part) && installed.includes('body')) {
    return 'The shell covers that mount. Seat this part before the body.';
  }
  if (part === 'body') {
    const missing = BODY_COVERS.filter((id) => !installed.includes(id));
    if (missing.length) {
      return 'The shell covers the rack and steering, so those parts need to be seated first.';
    }
  }
  const missing = missingPrereqs(part, installed);
  const host = missing[0];
  if (!host) return `${partLabel(part)} cannot attach yet.`;
  if (part === 'chassis') return 'The ladder frame seats on the empty bench.';
  return `${partLabel(part)} needs the ${partLabel(host).toLowerCase()} first.`;
}

export function canPlace(part: InstanceId, installed: readonly string[]): PlaceResult {
  if (installed.includes(part)) {
    return { ok: false, hint: 'That part is already on the car.', installed: uniqueInstalled(installed) };
  }
  if (OPEN_NOSE.has(part) && installed.includes('body')) {
    return { ok: false, hint: attachHint(part, installed), installed: uniqueInstalled(installed) };
  }
  const missing = missingPrereqs(part, installed);
  if (missing.length) {
    return { ok: false, hint: attachHint(part, installed), installed: uniqueInstalled(installed) };
  }
  return { ok: true, hint: null, installed: uniqueInstalled([...installed, part]) };
}

export function allInstalled(installed: readonly string[]): boolean {
  const have = new Set(installed);
  return ALL_INSTANCE_IDS.every((id) => have.has(id));
}

export function partLabel(id: InstanceId): string {
  switch (id) {
    case 'chassis':
      return 'Chassis ladder frame';
    case 'cradle':
      return 'Rear cradle & front bulkhead';
    case 'susp-rl':
    case 'susp-rr':
      return 'Rear coil spring';
    case 'susp-fl':
    case 'susp-fr':
      return 'Front coil spring';
    case 'susp-pins':
      return 'Suspension mount pins';
    case 'battery':
      return 'Compact battery pack';
    case 'motor':
      return 'Electric drive motor';
    case 'driveshaft':
      return 'Driveshaft';
    case 'rear-axle':
      return 'Rear axle & differential';
    case 'bearings':
      return 'Axle bearings';
    case 'rack':
      return 'Steering rack';
    case 'steer-pinion':
      return 'Pinion gear';
    case 'caps':
      return 'Brass end-caps';
    case 'link-l':
      return 'Left tie-rod';
    case 'link-r':
      return 'Right tie-rod';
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
    case 'body':
      return 'Cutaway birch body';
    case 'steer-wheel':
      return 'Cockpit steering wheel';
    case 'wheel-fl':
      return 'Front-left tire';
    case 'wheel-fr':
      return 'Front-right tire';
    case 'wheel-rl':
      return 'Rear-left tire';
    case 'wheel-rr':
      return 'Rear-right tire';
    case 'rotor-fl':
    case 'rotor-fr':
    case 'rotor-rl':
    case 'rotor-rr':
      return 'Brake rotor';
    case 'caliper-fl':
    case 'caliper-fr':
    case 'caliper-rl':
    case 'caliper-rr':
      return 'Brake caliper';
    case 'hub-fl':
    case 'hub-fr':
    case 'hub-rl':
    case 'hub-rr':
      return 'Brass hubcap';
  }
}

export function currentLessonStep(installed: readonly string[]): (typeof CAR_LESSON)[number] | null {
  const next = nextOpenPart(installed);
  if (!next) return CAR_LESSON[CAR_LESSON.length - 1] ?? null;
  return CAR_LESSON.find((step) => step.add.includes(next)) ?? null;
}

export function stepCaption(installed: readonly string[]): string {
  return currentLessonStep(installed)?.caption ?? '';
}
