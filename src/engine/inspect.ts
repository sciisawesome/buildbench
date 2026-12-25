import { isInstanceId, type InstanceId } from './build-flow';

export interface InspectState {
  inspected: InstanceId | null;
  installed: InstanceId[];
}

/** Clicking an installed part inspects it. It never takes the part off. */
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
