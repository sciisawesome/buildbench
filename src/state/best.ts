const KEY = 'build-bench-best-seconds';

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
