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
  'seat',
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

const GROUP_NOTES: Record<string, string> = {
  chassis: 'The ladder frame and cradle hold every axle, drivetrain, and steering mount in alignment.',
  axle: 'Coil springs and pins let each wheel follow the road while the frame stays steady.',
  steer: 'The battery, motor, driveshaft, and differential turn stored energy into rear-wheel torque.',
  rack: 'The toothed rack and brass end-caps slide side to side in the open nose.',
  column: 'The pinion and column turn cockpit rotation into rack travel.',
  links: 'Tie-rods carry the sliding rack out to both front knuckles.',
  kingpins: 'Vertical kingpins are the pivots the front wheels steer around.',
  knuckles: 'Knuckles hang on the kingpins and swing both front tires together.',
  wheel: 'The tilted brass wheel is the leverage that aims both front tires.',
  caps: 'Slate calipers clamp the spinning rotors when you press Brake.',
  seat: 'The birch seat is bolted flush to the chassis floor.',
  body: 'The cutaway birch shell leaves the drivetrain, suspension, and steering visible.',
  wheels: 'Rubber tires and brass hubcaps put motor torque and steering onto the road.',
};

export function placedGroupSummary(groupId: string): { name: string; note: string } | null {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  const note = GROUP_NOTES[groupId];
  if (!group || !note) return null;
  return { name: group.label, note };
}

export const TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'chassis', label: 'Frame', instances: ['chassis', 'cradle'] },
  { id: 'axle', label: 'Springs', instances: ['susp-rl', 'susp-rr', 'susp-fl', 'susp-fr', 'susp-pins'] },
  { id: 'steer', label: 'Power', instances: ['battery', 'motor', 'driveshaft', 'rear-axle', 'bearings'] },
  { id: 'rack', label: 'Rack', instances: ['rack', 'caps'] },
  { id: 'column', label: 'Column', instances: ['steer-pinion', 'column'] },
  { id: 'links', label: 'Tie-rods', instances: ['link-l', 'link-r'] },
  { id: 'kingpins', label: 'Kingpins', instances: ['kingpin-l', 'kingpin-r'] },
  { id: 'knuckles', label: 'Knuckles', instances: ['knuckle-l', 'knuckle-r'] },
  { id: 'wheel', label: 'Wheel', instances: ['steer-wheel'] },
  { id: 'caps', label: 'Brakes', instances: ['rotor-fl', 'rotor-fr', 'rotor-rl', 'rotor-rr', 'caliper-fl', 'caliper-fr', 'caliper-rl', 'caliper-rr'] },
  { id: 'seat', label: 'Seat', instances: ['seat'] },
  { id: 'body', label: 'Body', instances: ['body'] },
  { id: 'wheels', label: 'Wheels', instances: ['wheel-rl', 'wheel-rr', 'wheel-fl', 'wheel-fr', 'hub-fl', 'hub-fr', 'hub-rl', 'hub-rr'] },
];

function lessonRequires(): Record<InstanceId, readonly InstanceId[]> {
  const map = {} as Record<InstanceId, InstanceId[]>;
  const prior: InstanceId[] = [];
  for (const step of CAR_LESSON) {
    const earlier: InstanceId[] = [];
    for (const raw of step.add) {
      if (!(ALL_INSTANCE_IDS as readonly string[]).includes(raw)) continue;
      const id = raw as InstanceId;
      map[id] = [...prior, ...earlier];
      earlier.push(id);
    }
    prior.push(...earlier);
  }
  return map;
}

const REQUIRES: Record<InstanceId, readonly InstanceId[]> = lessonRequires();

const HINTS: Partial<Record<InstanceId, string>> = {
  chassis: 'Lay the ladder frame first. Every later part seats on its mounts.',
  rack: 'Seat the rack while the front nose is still open.',
  body: 'Lower the cutaway shell only after the mechanisms are seated.',
};

const DECK: MountTarget = { id: 'chassis.deck', instance: 'chassis', port: 'deck', label: 'Chassis deck' };

const TARGETS: Partial<Record<InstanceId, readonly MountTarget[]>> = {
  chassis: [{ id: 'workbench', instance: 'workbench', port: 'pad', label: 'Workbench pad' }],
  rack: [{ id: 'chassis.rack-guide', instance: 'chassis', port: 'rack-guide', label: 'Rack guide channel' }],
  'steer-pinion': [{ id: 'chassis.steer-mount', instance: 'chassis', port: 'steer-mount', label: 'Pinion boss' }],
  caps: [{ id: 'rack.end-l', instance: 'rack', port: 'end-l', label: 'Rack end-caps' }],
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
  return TARGETS[part] ?? [DECK];
}

export function canPlace(part: InstanceId, installed: readonly string[]): PlaceResult {
  if (installed.includes(part)) {
    return { ok: false, hint: 'That part is already on the car.', installed: uniqueInstalled(installed) };
  }
  const missing = missingPrereqs(part, installed);
  if (missing.length) {
    return { ok: false, hint: HINTS[part] ?? `Seat ${partLabel(part)} after the parts ahead of it.`, installed: uniqueInstalled(installed) };
  }
  return { ok: true, hint: null, installed: uniqueInstalled([...installed, part]) };
}

export function tryPlace(part: string, targetId: string, installed: readonly string[]): PlaceResult {
  if (!isInstanceId(part)) {
    return { ok: false, hint: 'Pick a part from the tray first.', installed: uniqueInstalled(installed) };
  }
  const ready = canPlace(part, installed);
  if (!ready.ok) return ready;
  const targets = mountTargets(part);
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
    case 'seat':
      return 'Birch cockpit seat';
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

export function buildWhisper(installed: readonly string[]): string {
  if (!nextOpenPart(installed)) return 'Your car is ready';
  const step = currentLessonStep(installed);
  const total = CAR_LESSON.length;
  if (!step) return 'Your car is ready';
  return `${step.subsystem} · Step ${step.n} / ${total} · ${step.title}`;
}

export function currentLessonStep(installed: readonly string[]): (typeof CAR_LESSON)[number] | null {
  const next = nextOpenPart(installed);
  if (!next) return CAR_LESSON[CAR_LESSON.length - 1] ?? null;
  return CAR_LESSON.find((step) => step.add.includes(next)) ?? null;
}

export function openLessonStep(installed: readonly string[]): (typeof CAR_LESSON)[number] | null {
  const next = nextOpenPart(installed);
  if (!next) return null;
  return CAR_LESSON.find((step) => step.add.includes(next)) ?? null;
}

export function stepCaption(installed: readonly string[]): string {
  return currentLessonStep(installed)?.caption ?? '';
}

export type SubsystemAnim = 'suspension' | 'drivetrain' | 'steering' | 'brakes' | 'hero';

const ANIM_AT: Record<number, SubsystemAnim> = {
  5: 'suspension',
  10: 'drivetrain',
  15: 'steering',
  17: 'brakes',
  22: 'hero',
};

export function subsystemCompletedBy(part: InstanceId, installed: readonly string[]): SubsystemAnim | null {
  const step = CAR_LESSON.find((item) => item.add.includes(part));
  if (!step || !ANIM_AT[step.n]) return null;
  if (!step.add.every((id) => installed.includes(id))) return null;
  return ANIM_AT[step.n] ?? null;
}
