const KEY = 'build-bench-best-seconds';
const BUILT_KEY = 'build-bench-built';

/** The best time on this device, or null. Private windows may refuse storage, and then there is none. */
export function loadBest(): number | null {
  try {
    const seconds = Number(localStorage.getItem(KEY));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export function saveBest(seconds: number): void {
  try {
    localStorage.setItem(KEY, seconds.toFixed(2));
  } catch {
    /* The time still counts for this visit. */
  }
}

/** Whether someone has built the car on this device before. A best time means that they have. */
export function hasBuilt(): boolean {
  try {
    return localStorage.getItem(BUILT_KEY) !== null || loadBest() !== null;
  } catch {
    return false;
  }
}

export function saveBuilt(): void {
  try {
    localStorage.setItem(BUILT_KEY, '1');
  } catch {
    /* It still counts for this visit. */
  }
}
