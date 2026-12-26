/** How far from the middle a thumb steers fully, in page pixels. It is the edge of the drawn wheel. */
export const FULL_SLIDE = 50;
/** How far the drawn wheel turns at full steering, in degrees. */
const WHEEL_TURN = 100;

export interface Slide {
  /** Where straight ahead is. It follows a thumb that slides too far, so turning back always works at once. */
  middle: number;
  axis: number;
}

export function moveSlide(slide: Slide, x: number): Slide {
  const middle = Math.min(x + FULL_SLIDE, Math.max(x - FULL_SLIDE, slide.middle));
  return { middle, axis: (x - middle) / FULL_SLIDE };
}

export function driveConsoleMarkup(): string {
  return `
    <div class="wheel-place" id="wheel-place">
    <svg class="steer-wheel" id="steer-wheel" viewBox="0 0 104 104" aria-hidden="true">
      <g id="steer-rotor">
        <circle class="steer-rim" cx="52" cy="52" r="44" />
        <path class="steer-spoke" d="M52 52 L88 34 M52 52 L16 34 M52 52 V94" />
        <path class="steer-band" d="M39 10 A44 44 0 0 1 65 10" />
        <circle class="steer-hub" cx="52" cy="52" r="13" />
      </g>
    </svg>
    </div>`;
}

export interface Thumb {
  /** Whether a finger or the mouse button is down on the road. */
  held: () => boolean;
  /** -1 for full left to 1 for full right. The newest finger steers. */
  axis: () => number;
}

/**
 * Pressing to the left or right of the middle steers that way for as long as the finger stays, and sliding changes how much.
 * It works anywhere on the page; only the buttons and links keep their own taps.
 * Fingers are followed at all times, so one that went down before the car could be steered counts as soon as it can.
 */
export function bindThumbSteer(active: () => boolean, middleFor: (x: number, y: number) => number): Thumb {
  const slides = new Map<number | string, Slide>();
  const onButton = (target: EventTarget | null) => target instanceof Element && target.closest('button, a') !== null;
  const follow = (id: number | string, x: number, y: number) => {
    slides.set(id, moveSlide(slides.get(id) ?? { middle: middleFor(x, y), axis: 0 }, x));
  };

  // The browser lists every finger that is down with each touch, so none can get lost or stay behind.
  const touches = 'ontouchstart' in window;
  const readTouches = (event: TouchEvent) => {
    const down = [...event.touches].filter((touch) => !onButton(touch.target));
    for (const id of [...slides.keys()]) {
      if (typeof id === 'number' && !down.some((touch) => touch.identifier === id)) slides.delete(id);
    }
    for (const touch of down) follow(touch.identifier, touch.clientX, touch.clientY);
    // Keeps the browser from taking the finger over for a menu, a selection or a swipe.
    if (active() && event.cancelable && !onButton(event.target)) event.preventDefault();
  };
  if (touches) {
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      window.addEventListener(type, readTouches, { passive: false, capture: true });
    }
  }

  const byPointer = (event: PointerEvent) => !touches || event.pointerType !== 'touch';
  const key = (event: PointerEvent) => `pointer ${event.pointerId}`;
  window.addEventListener('pointerdown', (event) => {
    if (byPointer(event) && event.button === 0 && !onButton(event.target)) follow(key(event), event.clientX, event.clientY);
  }, true);
  window.addEventListener('pointermove', (event) => {
    if (!slides.has(key(event))) return;
    if (event.buttons === 0) slides.delete(key(event));
    else follow(key(event), event.clientX, event.clientY);
  }, true);
  const lift = (event: PointerEvent) => slides.delete(key(event));
  window.addEventListener('pointerup', lift, true);
  window.addEventListener('pointercancel', lift, true);
  // A button let go outside the window is never reported. Fingers are, so they stay.
  window.addEventListener('blur', () => {
    for (const id of [...slides.keys()]) if (typeof id === 'string') slides.delete(id);
  });

  return { held: () => slides.size > 0, axis: () => [...slides.values()].at(-1)?.axis ?? 0 };
}

export function turnWheel(root: HTMLElement, axis: number): void {
  root.querySelector('#steer-rotor')?.setAttribute('transform', `rotate(${(axis * WHEEL_TURN).toFixed(1)} 52 52)`);
}
