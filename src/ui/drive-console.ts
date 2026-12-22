import {
  beginWheelGesture,
  moveWheelGesture,
  springVisualDeg,
  steerToVisualDeg,
  visualToSteerAxis,
  WHEEL_SPRING_MS,
  type WheelGestureState,
} from './steer-wheel';

export interface DriveConsoleHandlers {
  onSteer: (value: number) => void;
  onThrottle: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
  onDrift?: (held: boolean) => void;
  onPedals?: (gas: boolean, brake: boolean) => void;
}

const STEER_KEYS = new Set(['a', 'd', 'arrowleft', 'arrowright']);
const GAS_KEYS = new Set(['w', 'arrowup']);
const BRAKE_KEYS = new Set(['s', 'arrowdown']);
const DRIFT_KEYS = new Set([' ', 'shift']);

interface WheelGesture {
  pointerId: number;
  motion: WheelGestureState;
}

interface PedalHold {
  pointerId: number;
}

let wheelVisual = 0;
let wheelGesture: WheelGesture | null = null;
let springHandle = 0;
let springStarted = 0;
let springFrom = 0;
let gasHold: PedalHold | null = null;
let brakeHold: PedalHold | null = null;
let driftHold: PedalHold | null = null;
let boundRoot: HTMLElement | null = null;
let boundHandlers: DriveConsoleHandlers | null = null;
let driveConsoleBound = false;

export function driveConsoleMarkup(): string {
  return `
    <div class="drive-console" id="drive-console">
      <button type="button" class="steer-wheel" id="steer-wheel" aria-label="Steering wheel">
        <svg class="steer-wheel-svg" viewBox="0 0 104 104" aria-hidden="true">
          <line class="steer-tick" x1="52" y1="-5" x2="52" y2="-0.5" />
          <g class="steer-rotor" id="steer-rotor">
            <circle class="steer-rim" cx="52" cy="52" r="51" />
            <circle class="steer-rim-inner" cx="52" cy="52" r="42.5" />
            <path class="steer-band" d="M36.8 7.2 A51 51 0 0 1 67.2 7.2" />
            <path class="steer-spoke" d="M64.1 45 L88.4 31" />
            <path class="steer-spoke" d="M39.9 45 L15.6 31" />
            <path class="steer-spoke" d="M52 66 V94" />
            <circle class="steer-hub" cx="52" cy="52" r="12.2" />
            <circle class="steer-pin" cx="52" cy="52" r="3.4" />
          </g>
        </svg>
        <span class="drive-micro">STEER</span>
      </button>
      <div class="drive-pedals">
        <div class="brake-stack">
          <button type="button" class="drive-drift" id="drive-drift" aria-label="Drift">DRIFT</button>
          <button type="button" class="drive-pedal drive-brake" id="drive-brake" aria-label="Brake pedal">
          <svg class="pedal-svg brake-svg" viewBox="0 0 58 56" aria-hidden="true">
            <rect class="pedal-stem" x="26.4" y="1.5" width="5.2" height="11" rx="1.6" />
            <rect class="pedal-pad brake-pad" x="4" y="10" width="50" height="44" rx="9" />
            <path class="pedal-rib" d="M14 24 H44" />
            <path class="pedal-rib" d="M14 32 H44" />
            <path class="pedal-rib" d="M14 40 H44" />
          </svg>
          <span class="drive-micro">BRAKE</span>
        </button>
        </div>
        <button type="button" class="drive-pedal drive-gas" id="drive-gas" aria-label="Gas pedal">
          <svg class="pedal-svg gas-svg" viewBox="0 0 54 78" aria-hidden="true">
            <rect class="pedal-hinge" x="18" y="1.5" width="18" height="7.5" rx="1.8" />
            <rect class="pedal-pad gas-pad" x="8" y="8" width="38" height="68" rx="10" />
            <path class="pedal-rib" d="M19 20 V64" />
            <path class="pedal-rib" d="M27 20 V64" />
            <path class="pedal-rib" d="M35 20 V64" />
          </svg>
          <span class="drive-micro">GAS</span>
        </button>
      </div>
    </div>
  `;
}

export function bindDriveConsole(root: HTMLElement, handlers: DriveConsoleHandlers): void {
  boundRoot = root;
  boundHandlers = handlers;
  const wheel = root.querySelector<HTMLElement>('#steer-wheel');
  const gas = root.querySelector<HTMLElement>('#drive-gas');
  const brake = root.querySelector<HTMLElement>('#drive-brake');
  const drift = root.querySelector<HTMLElement>('#drive-drift');
  const driveConsole = root.querySelector<HTMLElement>('#drive-console');
  if (!wheel || !gas || !brake) return;

  wheel.addEventListener('pointerdown', (event) => onWheelDown(event, wheel, handlers));
  gas.addEventListener('pointerdown', (event) => onPedalDown(event, gas, 'gas', handlers));
  brake.addEventListener('pointerdown', (event) => onPedalDown(event, brake, 'brake', handlers));
  drift?.addEventListener('pointerdown', (event) => onPedalDown(event, drift, 'drift', handlers));

  for (const node of [wheel, gas, brake, drift]) {
    if (!node) continue;
    node.addEventListener('contextmenu', (event) => event.preventDefault());
    node.addEventListener('selectstart', (event) => event.preventDefault());
  }

  driveConsole?.addEventListener(
    'touchmove',
    (event) => {
      if (wheelGesture || gasHold || brakeHold || driftHold) event.preventDefault();
    },
    { passive: false },
  );

  if (!driveConsoleBound) {
    driveConsoleBound = true;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onDriveKeyDown);
    window.addEventListener('keyup', onDriveKeyUp);
    window.addEventListener('blur', releaseAllDrivePointers);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAllDrivePointers();
    });
  }
}

export function syncDriveConsole(
  root: HTMLElement,
  drive: { steer: number },
  keys: { gas: boolean; brake: boolean; drift?: boolean },
): void {
  wheelVisual = steerToVisualDeg(Number.isFinite(drive.steer) ? drive.steer : 0);
  applyWheelVisual(root, wheelVisual);
  setPedalPressed(root.querySelector('#drive-gas'), Boolean(gasHold) || keys.gas);
  setPedalPressed(root.querySelector('#drive-brake'), Boolean(brakeHold) || keys.brake);
  setPedalPressed(root.querySelector('#drive-drift'), Boolean(driftHold) || Boolean(keys.drift));
}

export function resetDriveConsole(root: HTMLElement, handlers?: DriveConsoleHandlers): void {
  releaseAllDrivePointers();
  cancelSpring();
  wheelVisual = 0;
  applyWheelVisual(root, 0);
  setPedalPressed(root.querySelector('#drive-gas'), false);
  setPedalPressed(root.querySelector('#drive-brake'), false);
  setPedalPressed(root.querySelector('#drive-drift'), false);
  handlers?.onSteerDirect(false);
  handlers?.onSteer(0);
  handlers?.onThrottle(0);
}

function onWheelDown(event: PointerEvent, wheel: HTMLElement, handlers: DriveConsoleHandlers): void {
  event.preventDefault();
  takeOverPointer(wheel, event.pointerId, wheelGesture?.pointerId);
  cancelSpring();
  handlers.onSteerDirect(true);
  wheelGesture = {
    pointerId: event.pointerId,
    motion: beginWheelGesture({
      startX: event.clientX,
      startY: event.clientY,
      startWheelDeg: wheelVisual,
    }),
  };
}

function onPedalDown(
  event: PointerEvent,
  pedal: HTMLElement,
  kind: 'gas' | 'brake' | 'drift',
  handlers: DriveConsoleHandlers,
): void {
  event.preventDefault();
  const previous = kind === 'gas' ? gasHold?.pointerId : kind === 'brake' ? brakeHold?.pointerId : driftHold?.pointerId;
  takeOverPointer(pedal, event.pointerId, previous);
  if (kind === 'gas') gasHold = { pointerId: event.pointerId };
  else if (kind === 'brake') brakeHold = { pointerId: event.pointerId };
  else driftHold = { pointerId: event.pointerId };
  setPedalPressed(pedal, true);
  publishThrottle(handlers);
}

function onPointerMove(event: PointerEvent): void {
  if (!wheelGesture || event.pointerId !== wheelGesture.pointerId || !boundHandlers) return;
  wheelGesture.motion = moveWheelGesture(wheelGesture.motion, event.clientX, event.clientY);
  wheelVisual = wheelGesture.motion.wheelDeg;
  if (boundRoot) applyWheelVisual(boundRoot, wheelVisual);
  boundHandlers.onSteerDirect(true);
  boundHandlers.onSteer(visualToSteerAxis(wheelVisual));
}

function onPointerUp(event: PointerEvent): void {
  releasePointerId(event.pointerId);
}

function releasePointerId(pointerId: number): void {
  if (!boundHandlers || !boundRoot) return;
  if (wheelGesture && pointerId === wheelGesture.pointerId) {
    wheelGesture = null;
    startSpring(boundRoot, boundHandlers);
  }
  if (gasHold && pointerId === gasHold.pointerId) {
    gasHold = null;
    publishThrottle(boundHandlers);
  }
  if (brakeHold && pointerId === brakeHold.pointerId) {
    brakeHold = null;
    publishThrottle(boundHandlers);
  }
  if (driftHold && pointerId === driftHold.pointerId) {
    driftHold = null;
    publishThrottle(boundHandlers);
  }
}

function releaseAllDrivePointers(): void {
  if (wheelGesture) releasePointerId(wheelGesture.pointerId);
  if (gasHold) releasePointerId(gasHold.pointerId);
  if (brakeHold) releasePointerId(brakeHold.pointerId);
  if (driftHold) releasePointerId(driftHold.pointerId);
  wheelGesture = null;
  gasHold = null;
  brakeHold = null;
  driftHold = null;
  if (boundHandlers) publishThrottle(boundHandlers);
}

function onDriveKeyDown(event: KeyboardEvent): void {
  const key = event.key.toLowerCase();
  if (!boundHandlers || !boundRoot) return;
  if (STEER_KEYS.has(key) && (springHandle || wheelGesture)) {
    if (!wheelGesture) {
      cancelSpring();
      boundHandlers.onSteerDirect(false);
    }
  }
  if (GAS_KEYS.has(key) || BRAKE_KEYS.has(key) || DRIFT_KEYS.has(key) || STEER_KEYS.has(key)) {
    setPedalPressed(boundRoot.querySelector('#drive-gas'), Boolean(gasHold) || GAS_KEYS.has(key) || keyHeld(GAS_KEYS));
    setPedalPressed(
      boundRoot.querySelector('#drive-brake'),
      Boolean(brakeHold) || BRAKE_KEYS.has(key) || keyHeld(BRAKE_KEYS),
    );
    setPedalPressed(
      boundRoot.querySelector('#drive-drift'),
      Boolean(driftHold) || DRIFT_KEYS.has(key) || keyHeld(DRIFT_KEYS),
    );
  }
}

function onDriveKeyUp(event: KeyboardEvent): void {
  if (!boundRoot) return;
  const key = event.key.toLowerCase();
  if (GAS_KEYS.has(key) || BRAKE_KEYS.has(key) || DRIFT_KEYS.has(key)) {
    setPedalPressed(boundRoot.querySelector('#drive-gas'), Boolean(gasHold) || keyHeld(GAS_KEYS, key));
    setPedalPressed(boundRoot.querySelector('#drive-brake'), Boolean(brakeHold) || keyHeld(BRAKE_KEYS, key));
    setPedalPressed(boundRoot.querySelector('#drive-drift'), Boolean(driftHold) || keyHeld(DRIFT_KEYS, key));
  }
}

function startSpring(root: HTMLElement, handlers: DriveConsoleHandlers): void {
  cancelSpring();
  springFrom = wheelVisual;
  springStarted = performance.now();
  handlers.onSteerDirect(true);
  const tick = (now: number) => {
    if (wheelGesture) {
      springHandle = 0;
      return;
    }
    const elapsed = now - springStarted;
    wheelVisual = springVisualDeg(springFrom, elapsed, WHEEL_SPRING_MS);
    applyWheelVisual(root, wheelVisual);
    handlers.onSteer(visualToSteerAxis(wheelVisual));
    if (elapsed < WHEEL_SPRING_MS && wheelVisual !== 0) {
      springHandle = requestAnimationFrame(tick);
      return;
    }
    springHandle = 0;
    wheelVisual = 0;
    applyWheelVisual(root, 0);
    handlers.onSteer(0);
    handlers.onSteerDirect(true);
  };
  springHandle = requestAnimationFrame(tick);
}

function cancelSpring(): void {
  if (springHandle) cancelAnimationFrame(springHandle);
  springHandle = 0;
}

function publishThrottle(handlers: DriveConsoleHandlers): void {
  handlers.onDrift?.(Boolean(driftHold));
  handlers.onPedals?.(Boolean(gasHold), Boolean(brakeHold));
  if (driftHold) handlers.onThrottle(1);
  else if (brakeHold) handlers.onThrottle(-1);
  else if (gasHold) handlers.onThrottle(1);
  else handlers.onThrottle(0);
}

function applyWheelVisual(root: HTMLElement, visualDeg: number): void {
  const rotor = root.querySelector<SVGGElement>('#steer-rotor');
  const wheel = root.querySelector<HTMLElement>('#steer-wheel');
  if (rotor) rotor.setAttribute('transform', `rotate(${visualDeg.toFixed(2)} 52 52)`);
  if (wheel) wheel.dataset.wheelDeg = visualDeg.toFixed(2);
}

function setPedalPressed(pedal: Element | null, pressed: boolean): void {
  if (!(pedal instanceof HTMLElement)) return;
  pedal.dataset.pressed = pressed ? 'true' : 'false';
  pedal.classList.toggle('is-pressed', pressed);
}

function takeOverPointer(target: HTMLElement, pointerId: number, previousId?: number): void {
  if (previousId !== undefined && previousId !== pointerId) {
    try {
      target.releasePointerCapture(previousId);
    } catch {
      /* stale capture */
    }
  }
  try {
    target.setPointerCapture(pointerId);
  } catch {
    // Synthetic pointers can reject capture; window listeners still track pointerId.
  }
}

function keyHeld(keys: Set<string>, ignore?: string): boolean {
  for (const key of keys) {
    if (ignore && key === ignore) continue;
    if (heldKeys.has(key)) return true;
  }
  return false;
}

const heldKeys = new Set<string>();
window.addEventListener('keydown', (event) => {
  heldKeys.add(event.key.toLowerCase());
});
window.addEventListener('keyup', (event) => {
  heldKeys.delete(event.key.toLowerCase());
});
