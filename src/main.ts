import './styles.css';
import * as THREE from 'three';
import { car01 } from '../registry/builds/car-01/build';
import { solveAssembly } from './engine/assembly';
import {
  ALL_INSTANCE_IDS,
  allInstalled,
  canPlace,
  isInstanceId,
  mountTargets,
  nextInGroup,
  tryPlace,
  type InstanceId,
} from './engine/build-flow';
import { runChecks } from './engine/checks';
import { adviseExperiment, stepDrive, type DrivePose } from './engine/experiment';
import { partReadout } from './engine/explain';
import { clickInstalledPart, removeInstalledPart } from './engine/inspect';
import { solveMotion } from './engine/motion';
import { stepSteerAngle } from './engine/steer';
import {
  clampState,
  defaultState,
  designParams,
  hashFromState,
  loadFromHash,
  type LabState,
} from './state/url';
import { Viewport, type LabMode } from './view/viewport';
import { groupPickId, mountChrome, syncChrome } from './ui/controls';
import { TRAY_GROUPS } from './engine/build-flow';
import { MANUAL_STEPS, manualStepFromInstalled } from './ui/manual';
import { partLabel } from './engine/build-flow';

const STORAGE_KEY = 'buildbench-car-01';

const viewportEl = document.querySelector<HTMLElement>('#viewport');
const chromeEl = document.querySelector<HTMLElement>('#chrome-root');
if (!viewportEl || !chromeEl) {
  throw new Error('BuildBench markup is missing a mount point');
}
const viewportHost: HTMLElement = viewportEl;
const chromeHost: HTMLElement = chromeEl;

const viewport = new Viewport(viewportHost);

let state = bootState();
let selected: InstanceId | null = null;
let justPlaced: string | null = null;
let hovered: string | null = null;
let inspected: InstanceId | null = null;
let dragging: InstanceId | null = null;
let dragPoint: THREE.Vector3 | null = null;
let hint = '';
let mode: LabMode = 'bench';
let driving = false;
let driveHandle = 0;
let lastTick = 0;
let rebuiltKey = '';
let pose: DrivePose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
let throttle = 0;
let steerAxis = 0;
let steerDirect = false;
let steerAngle = 0;
let manualOpen = false;
let manualStep = 0;
let lastRemoved: InstanceId[] | null = null;
let pointerDown: { x: number; y: number; id: string | null; at: number } | null = null;
let lastEmptyTap = 0;
let dragFromDock = false;
let reframePending = false;
const keys = new Set<string>();

function isMobileUi(): boolean {
  return window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
}

function placeGroupLabel(id: InstanceId): string {
  return TRAY_GROUPS.find((group) => group.instances.includes(id))?.label ?? partLabel(id);
}

function seatRadius(): number {
  return isMobileUi() ? 48 : 24;
}

mountChrome(chromeHost, {
  onParam: (key, value) => updateParam(key, value),
  onResetBench: () => resetBench(),
  onResetTune: () => resetTune(),
  onDrive: () => enterDrive(),
  onBench: () => enterBench(),
  onTune: () => enterTune(),
  onManual: (open) => setManual(open),
  onManualStep: (delta) => {
    manualStep = Math.max(0, Math.min(MANUAL_STEPS.length - 1, manualStep + delta));
    paint();
  },
  onPickGroup: (groupId) => pickGroup(groupId),
  onDockPointerDown: (groupId, event) => beginDockDrag(groupId, event),
  onRemove: () => removeInspected(),
  onUndo: () => undoRemove(),
  onReadyDrive: () => enterDrive(),
  onSteer: (value) => {
    steerAxis = value;
  },
  onSteerDirect: (direct) => {
    steerDirect = direct;
  },
  onThrottle: (value) => {
    throttle = value;
  },
  onPlace: () => placeSelected(),
  onReframe: () => {
    reframePending = true;
    viewport.reframe();
    paint();
  },
});
viewport.setOnCameraIdle(() => {
  if (mode !== 'drive') paint();
});

function bootState(): LabState {
  const loaded = loadFromHash(window.location.hash);
  if (loaded.notice) showNotice(loaded.notice);
  if (loaded.shared) showRemix(true);
  if (!window.location.hash) {
    const saved = readSaved();
    if (saved) return saved;
  }
  return loaded.state;
}

function readSaved(): LabState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return clampState(JSON.parse(raw) as LabState);
  } catch {
    return null;
  }
}

function persist(): void {
  const hash = hashFromState(state);
  if (window.location.hash !== hash) history.replaceState(null, '', hash);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
}

function updateParam(key: string, value: number): void {
  if (key in state.p) state = clampState({ ...state, p: { ...state.p, [key]: value } });
  if (mode === 'tune' && key === 'maxSteer') {
    state = clampState({ ...state, s: { ...state.s, steerInput: state.p.maxSteer } });
  }
  persist();
  paint();
}

function setInstalled(ids: readonly string[]): void {
  state = clampState({ ...state, a: ids as LabState['a'] });
  persist();
  paint();
}

function pickPart(id: string, autoFrame = true): void {
  if (!isInstanceId(id) || state.a.includes(id)) return;
  selected = id;
  inspected = null;
  const ready = canPlace(id, state.a);
  showHint(ready.ok ? `Seat the ${partLabel(id)} on its ghost socket.` : (ready.hint ?? ''));
  paint();
  if (autoFrame) frameSelectedSeat();
}

function nextOpenSeatId(part: InstanceId): string | null {
  return mountTargets(part)[0]?.id ?? null;
}

function frameSelectedSeat(): void {
  if (!selected || mode !== 'bench' || dragFromDock || dragging) return;
  const seatId = nextOpenSeatId(selected);
  const world = seatId ? viewport.seatWorld(seatId) : null;
  if (world) viewport.frameSeat(world);
}

function continueGroupSelection(part: InstanceId): void {
  const group = TRAY_GROUPS.find((item) => item.instances.includes(part));
  if (!group) return;
  const next = nextInGroup(group, state.a);
  if (next && canPlace(next, state.a).ok) pickPart(next);
}

function placeSelected(): void {
  if (!selected) return;
  const target = mountTargets(selected)[0];
  seatPart(selected, target?.id ?? null);
}

function pickGroup(groupId: string): void {
  const id = groupPickId(groupId, state.a);
  if (id) pickPart(id);
}

function beginDockDrag(groupId: string, event: PointerEvent): void {
  if (mode !== 'bench') return;
  const id = groupPickId(groupId, state.a);
  if (!id || !isInstanceId(id)) return;
  pickPart(id, false);
  dragging = id;
  dragFromDock = true;
  viewport.cancelCameraEase();
  viewport.setOrbitEnabled(false);
  const point = viewport.projectToPlane(event.clientX, event.clientY);
  dragPoint = point ? viewport.magneticSnap(id, event.clientX, event.clientY, point) : null;
  paint();
}

function seatPart(part: string, targetId: string | null): void {
  if (!isInstanceId(part)) return;
  if (!targetId) {
    const ready = canPlace(part, state.a);
    showHint(ready.ok ? 'Slide this piece onto its matching seat.' : (ready.hint ?? 'That part cannot seat yet.'));
    paint();
    return;
  }
  const ready = canPlace(part, state.a);
  if (!ready.ok) {
    showHint(ready.hint ?? 'That part cannot seat yet.');
    paint();
    return;
  }
  const result = tryPlace(part, targetId, state.a);
  if (!result.ok) {
    showHint(result.hint ?? 'That part cannot seat there yet.');
    paint();
    return;
  }
  justPlaced = part;
  selected = null;
  inspected = null;
  showHint('');
  setInstalled(result.installed);
  if (manualOpen) manualStep = manualStepFromInstalled(result.installed);
  continueGroupSelection(part);
}

function resetBench(): void {
  enterBench();
  state = defaultState();
  selected = null;
  justPlaced = null;
  inspected = null;
  lastRemoved = null;
  pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  viewport.clearTracks();
  showRemix(false);
  showHint('Select Chassis below to lay the deck');
  persist();
  paint();
}

function sheetPan(): number {
  if (window.innerWidth < 760) return 0;
  if (mode === 'tune' || (manualOpen && mode === 'bench')) return 180;
  return 0;
}

function setManual(open: boolean): void {
  manualOpen = open;
  inspected = null;
  viewport.setManualPan(sheetPan());
  if (open) manualStep = manualStepFromInstalled(state.a);
  paint();
}

function resetTune(): void {
  const fresh = defaultState();
  state = clampState({ ...state, p: { ...fresh.p } });
  persist();
  paint();
}

function enterDrive(): void {
  mode = 'drive';
  driving = true;
  steerDirect = false;
  selected = null;
  inspected = null;
  dragging = null;
  manualOpen = false;
  viewport.setManualPan(0);
  viewport.setMode('drive');
  lastTick = performance.now();
  if (!allInstalled(state.a)) {
    showHint('Finish assembling the car on Bench to drive it.');
  } else {
    showHint('');
  }
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
}

function enterTune(): void {
  mode = 'tune';
  driving = false;
  selected = null;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  steerDirect = false;
  state = clampState({ ...state, s: { ...state.s, steerInput: state.p.maxSteer } });
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
  manualOpen = false;
  viewport.setMode('tune');
  viewport.setManualPan(sheetPan());
  viewport.setCarPose(0, 0, 0, 0);
  paint();
}

function enterBench(): void {
  mode = 'bench';
  driving = false;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  steerDirect = false;
  state = clampState({ ...state, s: { ...state.s, steerInput: 0 } });
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
  viewport.setMode('bench');
  viewport.setManualPan(sheetPan());
  viewport.setCarPose(0, 0, 0, 0);
  paint();
}

function driveLoop(now: number): void {
  if (!driving) return;
  const dt = Math.min(0.05, (now - lastTick) / 1000);
  lastTick = now;
  const braking = keys.has(' ') || throttle < 0;
  const keyPush = keys.has('w') || keys.has('arrowup') ? 1 : 0;
  const keyReverse = keys.has('s') || keys.has('arrowdown') ? 1 : 0;
  const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
  const drivePush = braking ? 0 : (Math.max(0, throttle) || (keyPush - keyReverse)) * (state.p.pushImpulse ?? 1);
  if (steerDirect && !keySteer) {
    steerAngle = Math.max(-state.p.maxSteer, Math.min(state.p.maxSteer, steerAxis * state.p.maxSteer));
  } else {
    if (keySteer) steerDirect = false;
    steerAngle = stepSteerAngle(steerAngle, keySteer || steerAxis, state.p.maxSteer, dt);
  }
  state = clampState({ ...state, s: { ...state.s, steerInput: steerAngle } });
  const params = designParams(state);
  const assembly = solveAssembly(car01, params);
  const motion = solveMotion(car01, params, { rollDistance: pose.travel, steerInput: steerAngle }, assembly, state.a);
  const checks = runChecks(motion, params, assembly);
  const advice = adviseExperiment(state.a, checks, params, steerAngle);
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    pose = stepDrive(pose, dt, advice, state.p.wheelbase, steerAngle, drivePush, now / 1000, 0);
  } else if (drivePush) {
    pose = { ...pose, travel: pose.travel + drivePush * 30, speed: drivePush * 30 };
  }
  if (braking) pose = { ...pose, speed: pose.speed * 0.72 };
  viewport.recordTracks(params, state.a);
  persist();
  paint();
  if (driving) driveHandle = requestAnimationFrame(driveLoop);
}

function showNotice(text: string): void {
  const el = document.querySelector<HTMLElement>('#notice');
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
}

function showRemix(on: boolean): void {
  const el = document.querySelector<HTMLElement>('#remix-banner');
  if (el) el.hidden = !on;
}

function showHint(text: string): void {
  hint = text;
  const el = document.querySelector<HTMLElement>('#mount-hint');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text;
}

function inspectPart(id: InstanceId): void {
  const result = clickInstalledPart(state.a, id);
  inspected = result.inspected;
  selected = null;
  paint();
}

function removeInspected(): void {
  if (!inspected) return;
  lastRemoved = [...state.a];
  const result = removeInstalledPart(state.a, inspected);
  setInstalled(result.installed);
}

function undoRemove(): void {
  if (!lastRemoved) return;
  setInstalled(lastRemoved);
  lastRemoved = null;
}

function paint(): void {
  const params = designParams(state);
  const key = JSON.stringify(params);
  if (key !== rebuiltKey) {
    viewport.rebuild(car01, params);
    rebuiltKey = key;
  }
  const assembly = solveAssembly(car01, params);
  const motion = solveMotion(
    car01,
    params,
    { rollDistance: pose.travel || state.s.rollScrub, steerInput: mode === 'tune' ? state.p.maxSteer : state.s.steerInput },
    assembly,
    state.a,
  );
  const checks = runChecks(motion, params, assembly);
  viewport.apply(car01, params, motion, state.step, {
    installed: state.a,
    selected,
    justPlaced,
    hovered,
    dragging,
    dragPoint,
    inspected,
    mode,
  });
  const advice = adviseExperiment(state.a, checks, params, state.s.steerInput);
  viewport.setCarPose(pose.x, pose.z, pose.yaw, mode === 'drive' ? advice.lean : 0);
  viewport.resize();
  const inspectedCopy = inspected
    ? { name: partLabel(inspected), note: partReadout(inspected).split(' — ')[1] ?? partReadout(inspected) }
    : null;
  syncChrome(
    chromeHost,
    state,
    mode,
    manualOpen,
    manualStep,
    inspectedCopy,
    { steer: steerAngle, speed: pose.speed },
    allInstalled(state.a),
    {
      placeLabel: selected ? placeGroupLabel(selected) : null,
      placeable: selected ? canPlace(selected, state.a).ok : false,
      cameraMoved: !reframePending && viewport.cameraMovedFromDefault(),
    },
  );
  document.body.dataset.mode = mode;
  document.body.dataset.installed = String(state.a.length);
  document.body.classList.toggle('manual-open', manualOpen);
  justPlaced = null;

  window.__KIT__ = {
    getState: () => state,
    setParam: updateParam,
    getChecks: () => checks,
    getMotion: () => motion,
    encode: () => hashFromState(state),
    canvas: () => viewport.canvas(),
    exporters: 0,
    pickPart,
    seatPart,
    autoAssemble: () => {
      enterBench();
      selected = null;
      justPlaced = null;
      if (manualOpen) manualStep = manualStepFromInstalled(ALL_INSTANCE_IDS);
      showHint('');
      setInstalled(ALL_INSTANCE_IDS);
    },
    resetBench,
    enterDrive,
    enterBench,
    enterTune,
      setDriveInput: (nextThrottle: number, nextSteer: number) => {
      throttle = nextThrottle;
      steerAxis = nextSteer;
      steerDirect = false;
    },
    openManual: (open: boolean) => setManual(open),
    getHint: () => hint,
    getNote: () => '',
    getMode: () => mode,
    isDriving: () => driving,
    portScreenPoint: (id: string) => viewport.portScreenPoint(id),
    partScreenPoint: (id: string) => viewport.partScreenPoint(id),
    getPose: () => pose,
    getNoseForward: () => viewport.getNoseForward(),
    getCarRotationY: () => viewport.getCarRotationY(),
    getWheelSpinZ: (id?: string) => viewport.getWheelSpinZ(id),
    trackCount: () => viewport.trackCount(),
    unboxedCount: () => ALL_INSTANCE_IDS.length - state.a.length,
      inspect: (kind: 'steering' | 'drive' | 'chassis' | 'seated' | 'assembly') => viewport.inspect(kind, designParams(state)),
      overhead: () => viewport.overhead(),
      chassisScreenBox: () => viewport.chassisScreenBox(designParams(state), state.a.includes('chassis') && state.a.length > 1),
      previewSteer: (deg: number) => {
        state = clampState({ ...state, s: { ...state.s, steerInput: deg } });
        paint();
      },
    closeup: () => viewport.closeup(),
    seatWorld: (id: string) => viewport.seatWorld(id),
    seatSelected: () => {
      if (!selected) return;
      const target = mountTargets(selected)[0];
      seatPart(selected, target?.id ?? null);
    },
    explainPart: (id: string) => {
      if (!isInstanceId(id)) return '';
      return partReadout(id);
    },
    getReadout: () => (inspected ? partReadout(inspected) : ''),
    inspectPart: (id: string) => {
      if (isInstanceId(id)) inspectPart(id);
    },
    removeInspected,
    getInspected: () => inspected,
    getSteerAngle: () => steerAngle,
    getLookTarget: () => viewport.getLookTarget(),
    getCameraPosition: () => viewport.getCameraPosition(),
    isManualOpen: () => manualOpen,
  };
}

const canvasHost = viewport.canvas();
canvasHost.style.touchAction = 'none';
canvasHost.style.userSelect = 'none';
canvasHost.style.setProperty('-webkit-user-select', 'none');
canvasHost.style.setProperty('-webkit-touch-callout', 'none');
canvasHost.addEventListener('contextmenu', (event) => event.preventDefault());
canvasHost.addEventListener('selectstart', (event) => event.preventDefault());
canvasHost.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
canvasHost.addEventListener(
  'pointerdown',
  (event) => {
    if (mode !== 'bench') return;
    reframePending = false;
    viewport.cancelCameraEase();
    const hit = viewport.pick(event.clientX, event.clientY);
    pointerDown = { x: event.clientX, y: event.clientY, id: hit.instanceId, at: performance.now() };
    if (
      !selected &&
      hit.instanceId &&
      isInstanceId(hit.instanceId) &&
      !state.a.includes(hit.instanceId)
    ) {
      dragging = hit.instanceId;
      dragFromDock = false;
      viewport.setOrbitEnabled(false);
      pickPart(hit.instanceId, false);
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  },
  { capture: true },
);
canvasHost.addEventListener('pointermove', (event) => {
  const hit = viewport.pick(event.clientX, event.clientY);
  hovered = hit.instanceId;
  if (dragging && isInstanceId(dragging)) {
    const point = viewport.projectToPlane(event.clientX, event.clientY);
    dragPoint = point ? viewport.magneticSnap(dragging, event.clientX, event.clientY, point) : dragPoint;
    paint();
    return;
  }
  paint();
});
canvasHost.addEventListener('pointerup', (event) => {
  if (dragFromDock) return;
  const dx = pointerDown ? event.clientX - pointerDown.x : 0;
  const dy = pointerDown ? event.clientY - pointerDown.y : 0;
  const elapsed = pointerDown ? performance.now() - pointerDown.at : 999;
  const dragged = dragging;
  pointerDown = null;
  dragging = null;
  dragPoint = null;
  viewport.setOrbitEnabled(true);
  if (mode !== 'bench') return;
  const hit = viewport.pick(event.clientX, event.clientY);
  const moved = Math.hypot(dx, dy);
  const tap = moved < 10 && elapsed < 300;
  if (!tap) {
    if (dragged && moved >= 10 && !selected) {
      seatDraggedPart(dragged, event.clientX, event.clientY);
    } else {
      paint();
    }
    return;
  }
  if (selected) {
    const seat = placementSeat(selected, event.clientX, event.clientY, hit);
    if (seat) {
      seatPart(selected, seat);
      return;
    }
  }
  if (hit.instanceId && isInstanceId(hit.instanceId) && state.a.includes(hit.instanceId)) {
    inspectPart(hit.instanceId);
    return;
  }
  if (hit.instanceId && isInstanceId(hit.instanceId) && !state.a.includes(hit.instanceId)) {
    pickPart(hit.instanceId);
    return;
  }
  const now = performance.now();
  if (now - lastEmptyTap < 320) {
    reframePending = true;
    viewport.reframe();
    lastEmptyTap = 0;
    paint();
    return;
  }
  lastEmptyTap = now;
});

window.addEventListener(
  'pointermove',
  (event) => {
    if (!dragging || !isInstanceId(dragging)) return;
    const point = viewport.projectToPlane(event.clientX, event.clientY);
    dragPoint = point ? viewport.magneticSnap(dragging, event.clientX, event.clientY, point) : dragPoint;
    paint();
  },
  { capture: true },
);
window.addEventListener('pointerup', (event) => {
  if (!dragging || !isInstanceId(dragging)) return;
  const part = dragging;
  dragging = null;
  dragPoint = null;
  dragFromDock = false;
  viewport.setOrbitEnabled(true);
  seatDraggedPart(part, event.clientX, event.clientY);
});

function inferSeat(part: InstanceId, hostId: string | null): string | null {
  if (!hostId) return null;
  const targets = mountTargets(part);
  const match = targets.find((target) => target.instance === hostId);
  return match?.id ?? null;
}

function placementSeat(
  part: InstanceId,
  clientX: number,
  clientY: number,
  hit: { instanceId: string | null; seatId: string | null },
): string | null {
  const near = viewport.nearestSeat(part, clientX, clientY);
  const forgiving = viewport.seatNear(mountTargets(part).map((target) => target.id), clientX, clientY, seatRadius());
  return hit.seatId ?? inferSeat(part, hit.instanceId) ?? forgiving ?? (near && near.dist <= seatRadius() ? near.id : null);
}

function seatDraggedPart(part: InstanceId, clientX: number, clientY: number): void {
  const hit = viewport.pick(clientX, clientY);
  const seat = placementSeat(part, clientX, clientY, hit);
  if (seat) seatPart(part, seat);
  else paint();
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key);
  if (mode === 'drive' && (key === ' ' || key.startsWith('arrow') || key === 'r')) {
    event.preventDefault();
    if (key === 'r') {
      pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
      viewport.clearTracks();
    }
  }
  if ((event.key === ' ' || event.key === 'Enter') && mode === 'bench' && selected) {
    event.preventDefault();
    const target = mountTargets(selected)[0];
    seatPart(selected, target?.id ?? null);
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

window.addEventListener('hashchange', () => {
  const loaded = loadFromHash(window.location.hash);
  state = loaded.state;
  if (loaded.notice) showNotice(loaded.notice);
  showRemix(loaded.shared);
  paint();
});

const preventGesture = (event: Event) => {
  event.preventDefault();
};
document.addEventListener('gesturestart', preventGesture as EventListener);
document.addEventListener('gesturechange', preventGesture as EventListener);

paint();
if (!state.a.length && mode === 'bench') {
  showHint('Select Chassis below to lay the deck');
}

declare global {
  interface Window {
    __KIT__?: {
      getState: () => LabState;
      setParam: (key: string, value: number) => void;
      getChecks: () => ReturnType<typeof runChecks>;
      getMotion: () => ReturnType<typeof solveMotion>;
      encode: () => string;
      canvas: () => HTMLCanvasElement;
      exporters: number;
      pickPart: (id: string) => void;
      seatPart: (part: string, targetId: string | null) => void;
      autoAssemble: () => void;
      resetBench: () => void;
      enterDrive: () => void;
      enterBench: () => void;
      enterTune: () => void;
      setDriveInput: (throttle: number, steer: number) => void;
      openManual: (open: boolean) => void;
      getHint: () => string;
      getNote: () => string;
      getMode: () => LabMode;
      isDriving: () => boolean;
      portScreenPoint: (id: string) => { x: number; y: number } | null;
      partScreenPoint: (id: string) => { x: number; y: number } | null;
      getPose: () => DrivePose;
      getNoseForward: () => { x: number; z: number };
      getCarRotationY: () => number;
      getWheelSpinZ: (id?: string) => number | null;
      trackCount: () => number;
      unboxedCount: () => number;
      inspect: (kind: 'steering' | 'drive' | 'chassis' | 'seated' | 'assembly') => void;
      overhead: () => void;
      chassisScreenBox: () => { left: number; right: number; top: number; bottom: number };
      closeup: () => void;
      seatWorld: (id: string) => [number, number, number] | null;
      seatSelected: () => void;
      explainPart: (id: string) => string;
      getReadout: () => string;
      inspectPart: (id: string) => void;
      removeInspected: () => void;
      getInspected: () => string | null;
      getSteerAngle: () => number;
      getLookTarget: () => { x: number; y: number; z: number };
      getCameraPosition: () => { x: number; y: number; z: number };
      isManualOpen: () => boolean;
      previewSteer: (deg: number) => void;
    };
  }
}
