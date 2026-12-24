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
  seat: ['chassis'],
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
  seat: [{ id: 'chassis.deck', instance: 'chassis', port: 'deck', label: 'Chassis floor' }],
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

export function physicalRequires(part: InstanceId): readonly InstanceId[] {
  return REQUIRES[part];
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

export function mountTargets(part: InstanceId): readonly MountTarget[] {
  return TARGETS[part] ?? [DECK];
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

export function nextLessonStepForGroup(
  groupId: string,
  installed: readonly string[],
): (typeof CAR_LESSON)[number] | null {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  if (!group) return null;
  const have = new Set(installed);
  return (
    CAR_LESSON.find((step) =>
      step.add.some((raw) => isInstanceId(raw) && group.instances.includes(raw) && !have.has(raw)),
    ) ?? null
  );
}

export function trySeatLessonStep(
  step: (typeof CAR_LESSON)[number],
  installed: readonly string[],
  only?: readonly InstanceId[],
): PlaceResult {
  let current = uniqueInstalled(installed);
  let seated = false;
  for (const raw of step.add) {
    if (!isInstanceId(raw) || current.includes(raw)) continue;
    if (only && !only.includes(raw)) continue;
    const ready = canPlace(raw, current);
    if (!ready.ok) return ready;
    current = ready.installed;
    seated = true;
  }
  if (!seated) {
    return { ok: false, hint: 'Those parts are already on the car.', installed: current };
  }
  return { ok: true, hint: null, installed: current };
}

export function groupForInstance(id: InstanceId): TrayGroup | undefined {
  return TRAY_GROUPS.find((group) => group.instances.includes(id));
}

function groupNeedsWord(label: string): 'need' | 'needs' {
  return /s$/.test(label) ? 'need' : 'needs';
}

export function neededTrayGroup(groupId: string, installed: readonly string[]): string | null {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  const step = nextLessonStepForGroup(groupId, installed);
  if (!group || !step) return null;
  let current = uniqueInstalled(installed);
  for (const raw of step.add) {
    if (!isInstanceId(raw) || current.includes(raw) || !group.instances.includes(raw)) continue;
    const ready = canPlace(raw, current);
    if (ready.ok) {
      current = ready.installed;
      continue;
    }
    if (OPEN_NOSE.has(raw) && current.includes('body')) return 'body';
    if (raw === 'body') {
      const missing = BODY_COVERS.find((id) => !current.includes(id));
      return missing ? groupForInstance(missing)?.id ?? null : null;
    }
    const host = missingPrereqs(raw, current)[0];
    return host ? groupForInstance(host)?.id ?? null : null;
  }
  return null;
}

export function trayRefusalHint(groupId: string, installed: readonly string[]): string {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  const neededId = neededTrayGroup(groupId, installed);
  const needed = TRAY_GROUPS.find((item) => item.id === neededId);
  if (group && needed && needed.id !== group.id) {
    return `${group.label} ${groupNeedsWord(group.label)} ${needed.label} first.`;
  }
  const fallback = trySeatLessonStep(nextLessonStepForGroup(groupId, installed) ?? CAR_LESSON[0]!, installed, group?.instances);
  return fallback.hint ?? 'That part cannot attach yet.';
}

export function trySeatGroup(groupId: string, installed: readonly string[]): PlaceResult {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  const step = nextLessonStepForGroup(groupId, installed);
  if (!group || !step) {
    return { ok: false, hint: 'Those parts are already on the car.', installed: uniqueInstalled(installed) };
  }
  const result = trySeatLessonStep(step, installed, group.instances);
  if (result.ok) return result;
  return { ...result, hint: trayRefusalHint(groupId, installed) };
}

export function groupCanSeat(groupId: string, installed: readonly string[]): boolean {
  return trySeatGroup(groupId, installed).ok;
}

export function readyGroupIds(installed: readonly string[]): string[] {
  return TRAY_GROUPS.filter((group) => groupCanSeat(group.id, installed)).map((group) => group.id);
}

export function trayCue(installed: readonly string[], selected: string | null = null): string {
  if (allInstalled(installed)) return '';
  if (selected) return 'This is where it goes.';
  return '';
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
  return '';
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
