/** How far a thumb slides for full steering, in page pixels. */
export const FULL_SLIDE = 62;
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
    <svg class="steer-wheel" id="steer-wheel" viewBox="0 0 104 104" aria-hidden="true">
      <g id="steer-rotor">
        <circle class="steer-rim" cx="52" cy="52" r="44" />
        <path class="steer-spoke" d="M52 52 L88 34 M52 52 L16 34 M52 52 V94" />
        <path class="steer-band" d="M39 10 A44 44 0 0 1 65 10" />
        <circle class="steer-hub" cx="52" cy="52" r="13" />
      </g>
    </svg>`;
}

/** A thumb anywhere on the page steers while the car drives. Only the buttons and links keep their own taps. */
export function bindThumbSteer(active: () => boolean, onSteer: (axis: number) => void): void {
  let held: { pointer: number; slide: Slide } | null = null;
  const letGo = () => {
    if (!held) return;
    held = null;
    onSteer(0);
  };
  window.addEventListener('pointerdown', (event) => {
    if (!active() || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    held = { pointer: event.pointerId, slide: { middle: event.clientX, axis: 0 } };
    onSteer(0);
  });
  window.addEventListener('pointermove', (event) => {
    if (!held || held.pointer !== event.pointerId) return;
    held.slide = moveSlide(held.slide, event.clientX);
    onSteer(held.slide.axis);
  });
  const end = (event: PointerEvent) => {
    if (held?.pointer === event.pointerId) letGo();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', letGo);
}

export function turnWheel(root: HTMLElement, axis: number): void {
  root.querySelector('#steer-rotor')?.setAttribute('transform', `rotate(${(axis * WHEEL_TURN).toFixed(1)} 52 52)`);
}
