import { isInstanceId, physicalRequires, type InstanceId } from './build-flow';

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

export function removeInstalledPart(
  installed: readonly string[],
  id: string,
): { inspected: InstanceId | null; installed: InstanceId[]; removed: boolean } {
  const nextInstalled = installed.filter(isInstanceId);
  if (!isInstanceId(id) || id === 'chassis' || !nextInstalled.includes(id)) {
    return { inspected: isInstanceId(id) ? id : null, installed: nextInstalled, removed: false };
  }
  const drop = new Set<InstanceId>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const part of nextInstalled) {
      if (drop.has(part)) continue;
      if (physicalRequires(part).some((host) => drop.has(host))) {
        drop.add(part);
        grew = true;
      }
    }
  }
  return {
    inspected: id,
    installed: nextInstalled.filter((item) => !drop.has(item)),
    removed: true,
  };
}
