import {
  blendWheelVisual,
  clampVisualDeg,
  pointerAngle,
  springVisualDeg,
  startsNearCenterOrTop,
  steerToVisualDeg,
  unwrapRadians,
  visualToSteerAxis,
  WHEEL_SPRING_MS,
} from './steer-wheel';

export interface DriveConsoleHandlers {
  onSteer: (value: number) => void;
  onThrottle: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
}

const STEER_KEYS = new Set(['a', 'd', 'arrowleft', 'arrowright']);
const GAS_KEYS = new Set(['w', 'arrowup']);
const BRAKE_KEYS = new Set([' ', 's', 'arrowdown']);

interface WheelGesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastAngle: number;
  startVisual: number;
  circularVisual: number;
  orbitDeg: number;
  forgive: boolean;
  centerX: number;
  centerY: number;
}

interface PedalHold {
  pointerId: number;
}

let wheelVisual = 0;
let wheelSettling = false;
let wheelGesture: WheelGesture | null = null;
let springHandle = 0;
let springStarted = 0;
let springFrom = 0;
let gasHold: PedalHold | null = null;
let brakeHold: PedalHold | null = null;
let boundRoot: HTMLElement | null = null;
let boundHandlers: DriveConsoleHandlers | null = null;

export function driveConsoleMarkup(): string {
  return `
    <div class="drive-console" id="drive-console">
      <button type="button" class="steer-wheel" id="steer-wheel" aria-label="Steering wheel">
        <svg class="steer-wheel-svg" viewBox="0 0 124 124" aria-hidden="true">
          <line class="steer-tick" x1="62" y1="2.5" x2="62" y2="8" />
          <g class="steer-rotor" id="steer-rotor">
            <circle class="steer-rim" cx="62" cy="62" r="52" />
            <circle class="steer-rim-inner" cx="62" cy="62" r="43.5" />
            <path class="steer-band" d="M46.5 16.8 A52 52 0 0 1 77.5 16.8" />
            <path class="steer-spoke" d="M74.5 62 H104.2" />
            <path class="steer-spoke" d="M49.5 62 H19.8" />
            <path class="steer-spoke" d="M62 74.5 V104.2" />
            <circle class="steer-hub" cx="62" cy="62" r="12.2" />
            <circle class="steer-pin" cx="62" cy="62" r="3.4" />
          </g>
        </svg>
        <span class="drive-micro">STEER</span>
      </button>
      <div class="drive-pedals">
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
  if (!wheel || !gas || !brake) return;

  wheel.addEventListener('pointerdown', (event) => onWheelDown(event, wheel, handlers));
  gas.addEventListener('pointerdown', (event) => onPedalDown(event, gas, 'gas', handlers));
  brake.addEventListener('pointerdown', (event) => onPedalDown(event, brake, 'brake', handlers));

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onDriveKeyDown);
  window.addEventListener('keyup', onDriveKeyUp);

  for (const node of [wheel, gas, brake]) {
    node.addEventListener('contextmenu', (event) => event.preventDefault());
    node.addEventListener('selectstart', (event) => event.preventDefault());
  }
}

export function syncDriveConsole(
  root: HTMLElement,
  drive: { steer: number },
  keys: { gas: boolean; brake: boolean },
): void {
  if (!wheelGesture && !springHandle && !wheelSettling) {
    wheelVisual = steerToVisualDeg(drive.steer);
  }
  if (wheelSettling && Math.abs(drive.steer) < 0.5) wheelSettling = false;
  applyWheelVisual(root, wheelVisual);
  setPedalPressed(root.querySelector('#drive-gas'), Boolean(gasHold) || keys.gas);
  setPedalPressed(root.querySelector('#drive-brake'), Boolean(brakeHold) || keys.brake);
}

export function resetDriveConsole(root: HTMLElement, handlers?: DriveConsoleHandlers): void {
  cancelSpring();
  wheelGesture = null;
  wheelSettling = false;
  gasHold = null;
  brakeHold = null;
  wheelVisual = 0;
  applyWheelVisual(root, 0);
  setPedalPressed(root.querySelector('#drive-gas'), false);
  setPedalPressed(root.querySelector('#drive-brake'), false);
  handlers?.onSteerDirect(false);
  handlers?.onSteer(0);
  handlers?.onThrottle(0);
}

function onWheelDown(event: PointerEvent, wheel: HTMLElement, handlers: DriveConsoleHandlers): void {
  event.preventDefault();
  capturePointer(wheel, event.pointerId);
  cancelSpring();
  wheelSettling = false;
  handlers.onSteerDirect(true);
  const box = wheel.getBoundingClientRect();
  const svg = wheel.querySelector('.steer-wheel-svg')?.getBoundingClientRect() ?? box;
  const centerX = svg.left + svg.width / 2;
  const centerY = svg.top + svg.height / 2;
  const radius = Math.min(svg.width, svg.height) * (52 / 124);
  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;
  wheelGesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    lastAngle: pointerAngle(dx, dy),
    startVisual: wheelVisual,
    circularVisual: wheelVisual,
    orbitDeg: 0,
    forgive: startsNearCenterOrTop(event.clientX, event.clientY, centerX, centerY, radius),
    centerX,
    centerY,
  };
}

function onPedalDown(
  event: PointerEvent,
  pedal: HTMLElement,
  kind: 'gas' | 'brake',
  handlers: DriveConsoleHandlers,
): void {
  event.preventDefault();
  capturePointer(pedal, event.pointerId);
  if (kind === 'gas') gasHold = { pointerId: event.pointerId };
  else brakeHold = { pointerId: event.pointerId };
  setPedalPressed(pedal, true);
  publishThrottle(handlers);
}

function onPointerMove(event: PointerEvent): void {
  if (!wheelGesture || event.pointerId !== wheelGesture.pointerId || !boundHandlers) return;
  const dx = event.clientX - wheelGesture.centerX;
  const dy = event.clientY - wheelGesture.centerY;
  const radius = Math.hypot(dx, dy);
  if (radius > 6) {
    const angle = pointerAngle(dx, dy);
    const deltaDeg = (unwrapRadians(angle - wheelGesture.lastAngle) * 180) / Math.PI;
    wheelGesture.lastAngle = angle;
    wheelGesture.circularVisual = clampVisualDeg(wheelGesture.circularVisual + deltaDeg);
    wheelGesture.orbitDeg += deltaDeg;
  }
  wheelVisual = blendWheelVisual({
    startVisual: wheelGesture.startVisual,
    circularVisual: wheelGesture.circularVisual,
    horizontalDx: event.clientX - wheelGesture.startX,
    orbitDeg: wheelGesture.orbitDeg,
    forgive: wheelGesture.forgive,
  });
  if (boundRoot) applyWheelVisual(boundRoot, wheelVisual);
  boundHandlers.onSteerDirect(true);
  boundHandlers.onSteer(visualToSteerAxis(wheelVisual));
}

function onPointerUp(event: PointerEvent): void {
  if (!boundHandlers || !boundRoot) return;
  if (wheelGesture && event.pointerId === wheelGesture.pointerId) {
    wheelGesture = null;
    startSpring(boundRoot, boundHandlers);
  }
  if (gasHold && event.pointerId === gasHold.pointerId) {
    gasHold = null;
    publishThrottle(boundHandlers);
  }
  if (brakeHold && event.pointerId === brakeHold.pointerId) {
    brakeHold = null;
    publishThrottle(boundHandlers);
  }
}

function onDriveKeyDown(event: KeyboardEvent): void {
  const key = event.key.toLowerCase();
  if (!boundHandlers || !boundRoot) return;
  if (STEER_KEYS.has(key) && (springHandle || wheelGesture)) {
    if (!wheelGesture) {
      cancelSpring();
      wheelSettling = false;
      boundHandlers.onSteerDirect(false);
    }
  }
  if (GAS_KEYS.has(key) || BRAKE_KEYS.has(key) || STEER_KEYS.has(key)) {
    setPedalPressed(boundRoot.querySelector('#drive-gas'), Boolean(gasHold) || GAS_KEYS.has(key) || keyHeld(GAS_KEYS));
    setPedalPressed(
      boundRoot.querySelector('#drive-brake'),
      Boolean(brakeHold) || BRAKE_KEYS.has(key) || keyHeld(BRAKE_KEYS),
    );
  }
}

function onDriveKeyUp(event: KeyboardEvent): void {
  if (!boundRoot) return;
  const key = event.key.toLowerCase();
  if (GAS_KEYS.has(key) || BRAKE_KEYS.has(key)) {
    setPedalPressed(boundRoot.querySelector('#drive-gas'), Boolean(gasHold) || keyHeld(GAS_KEYS, key));
    setPedalPressed(boundRoot.querySelector('#drive-brake'), Boolean(brakeHold) || keyHeld(BRAKE_KEYS, key));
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
    wheelSettling = true;
  };
  springHandle = requestAnimationFrame(tick);
}

function cancelSpring(): void {
  if (springHandle) cancelAnimationFrame(springHandle);
  springHandle = 0;
}

function publishThrottle(handlers: DriveConsoleHandlers): void {
  if (brakeHold) handlers.onThrottle(-1);
  else if (gasHold) handlers.onThrottle(1);
  else handlers.onThrottle(0);
}

function applyWheelVisual(root: HTMLElement, visualDeg: number): void {
  const rotor = root.querySelector<SVGGElement>('#steer-rotor');
  const wheel = root.querySelector<HTMLElement>('#steer-wheel');
  if (rotor) rotor.setAttribute('transform', `rotate(${visualDeg.toFixed(2)} 62 62)`);
  if (wheel) wheel.dataset.wheelDeg = visualDeg.toFixed(2);
}

function setPedalPressed(pedal: Element | null, pressed: boolean): void {
  if (!(pedal instanceof HTMLElement)) return;
  pedal.dataset.pressed = pressed ? 'true' : 'false';
  pedal.classList.toggle('is-pressed', pressed);
}

function capturePointer(target: HTMLElement, pointerId: number): void {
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
