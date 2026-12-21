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

const DEPENDENTS: Partial<Record<InstanceId, readonly InstanceId[]>> = {
  'rear-axle': ['wheel-rl', 'wheel-rr'],
  'knuckle-l': ['wheel-fl'],
  'knuckle-r': ['wheel-fr'],
  body: ['steer-wheel', 'seat', 'wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'],
  column: ['steer-wheel'],
};

export function removeInstalledPart(
  installed: readonly string[],
  id: string,
): { inspected: InstanceId | null; installed: InstanceId[]; removed: boolean } {
  const nextInstalled = installed.filter(isInstanceId);
  if (!isInstanceId(id) || id === 'chassis' || !nextInstalled.includes(id)) {
    return { inspected: isInstanceId(id) ? id : null, installed: nextInstalled, removed: false };
  }
  const drop = new Set<InstanceId>([id, ...(DEPENDENTS[id] ?? [])]);
  return {
    inspected: id,
    installed: nextInstalled.filter((item) => !drop.has(item)),
    removed: true,
  };
}
