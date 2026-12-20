import { isInstanceId, type InstanceId } from './build-flow';

export interface InspectState {
  inspected: InstanceId | null;
  installed: InstanceId[];
}

/** Clicking an installed part inspects it. Removal requires an explicit Remove/Undo. */
export function clickInstalledPart(
  installed: readonly string[],
  clickedId: string,
): { inspected: InstanceId | null; installed: InstanceId[]; removed: boolean } {
  const nextInstalled = installed.filter(isInstanceId);
  if (!isInstanceId(clickedId) || !nextInstalled.includes(clickedId)) {
    return { inspected: null, installed: nextInstalled, removed: false };
  }
  return { inspected: clickedId, installed: nextInstalled, removed: false };
}

const WHEEL_CAPS: Record<string, InstanceId> = {
  'wheel-rl': 'clip-1',
  'wheel-rr': 'clip-2',
  'wheel-fl': 'clip-3',
  'wheel-fr': 'clip-4',
};

export function removeInstalledPart(
  installed: readonly string[],
  id: string,
): { inspected: InstanceId | null; installed: InstanceId[]; removed: boolean } {
  const nextInstalled = installed.filter(isInstanceId);
  if (!isInstanceId(id) || id === 'chassis' || !nextInstalled.includes(id)) {
    return { inspected: isInstanceId(id) ? id : null, installed: nextInstalled, removed: false };
  }
  const drop = new Set<InstanceId>([id]);
  const cap = WHEEL_CAPS[id];
  if (cap) drop.add(cap);
  return {
    inspected: id,
    installed: nextInstalled.filter((item) => !drop.has(item)),
    removed: true,
  };
}
