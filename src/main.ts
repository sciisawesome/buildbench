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
  nextOpenPart,
  tryPlace,
  type InstanceId,
} from './engine/build-flow';
import { runChecks } from './engine/checks';
import { partReadout } from './engine/explain';
import { clickInstalledPart, removeInstalledPart } from './engine/inspect';
import { solveMotion } from './engine/motion';
import { clampSteerAngle, stepSteerAngle } from './engine/steer';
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
import { partLabel } from './engine/build-flow';
import {
  crashFromPose,
  jumpDistance,
  onFarPad,
  potatoRack,
  shouldLaunch,
  stepPotatoes,
  stepStuntPose,
  type StuntPose,
  type StuntPotato,
} from './engine/stunt';
import { evaluateLab, peakRpm, potatoesEjected, type LabLevers } from './engine/lab';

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
let selected: InstanceId | null = nextOpenPart([]);
let justPlaced: string | null = null;
let hovered: string | null = null;
let inspected: InstanceId | null = null;
let dragging: InstanceId | null = null;
let dragPoint: THREE.Vector3 | null = null;
let hint = '';
let mode: LabMode = 'build';
let driving = false;
let driveHandle = 0;
let lastTick = 0;
let rebuiltKey = '';
let pose: StuntPose = spawnPose();
let throttle = 0;
let steerAxis = 0;
let steerDirect = false;
let steerAngle = 0;
let lastRemoved: InstanceId[] | null = null;
let pointerDown: { x: number; y: number; id: string | null; at: number } | null = null;
let lastEmptyTap = 0;
let dragFromDock = false;
let reframePending = false;
let unlocked = allInstalled(state.a);
let potatoes: StuntPotato[] = potatoRack();
let bowled = 0;
let bestJump = 0;
let launchX = 0;
let airborne = false;
let crashed = false;
let completed = false;
let labLevers: LabLevers = { rpm: 0, wind: 0, ballast: 1 };
let labCert: {
  rpm: number;
  part: string;
  ejected: number;
  ballast: number;
  verdict: string;
} | null = null;
let labSlow = false;
const keys = new Set<string>();

function spawnPose(): StuntPose {
  return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, travel: 0, speed: 0, vy: 0 };
}

function isMobileUi(): boolean {
  return window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
}

function seatRadius(): number {
  return isMobileUi() ? 48 : 28;
}

mountChrome(chromeHost, {
  onParam: (key, value) => updateParam(key, value),
  onResetBench: () => resetBench(),
  onResetTune: () => resetTune(),
  onStunt: () => enterStunt(),
  onBuild: () => enterBuild(),
  onTune: () => enterTune(),
  onLab: () => enterLab(),
  onInstant: () => instantBuild(),
  onPickGroup: (groupId) => pickGroup(groupId),
  onDockPointerDown: (groupId, event) => beginDockDrag(groupId, event),
  onRemove: () => removeInspected(),
  onUndo: () => undoRemove(),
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
  onReassemble: () => reassembleRetry(),
  onRunAgain: () => enterStunt(),
  onLabLever: (key, value) => {
    labLevers = { ...labLevers, [key]: value };
    viewport.stepLabScene(0.016, labLevers.rpm, labLevers.wind, labLevers.ballast);
    paint();
  },
  onLabRebuild: () => enterLab(),
});
viewport.setOnCameraIdle(() => {
  if (mode !== 'stunt') paint();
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
  unlocked = unlocked || allInstalled(state.a);
  persist();
  paint();
}

function pickPart(id: string, autoFrame = true): void {
  if (!isInstanceId(id) || state.a.includes(id)) return;
  selected = id;
  inspected = null;
  paint();
  if (autoFrame) frameSelectedSeat();
}

function nextOpenSeatId(part: InstanceId): string | null {
  return mountTargets(part)[0]?.id ?? null;
}

function frameSelectedSeat(): void {
  if (!selected || mode !== 'build' || dragFromDock || dragging) return;
  const seatId = nextOpenSeatId(selected);
  const world = seatId ? viewport.seatWorld(seatId) : null;
  if (world) viewport.frameSeat(world);
}

function continueGroupSelection(part: InstanceId): void {
  const group = TRAY_GROUPS.find((item) => item.instances.includes(part));
  const next = group ? nextInGroup(group, state.a) : nextOpenPart(state.a);
  if (next && canPlace(next, state.a).ok) pickPart(next);
  else if (nextOpenPart(state.a)) pickPart(nextOpenPart(state.a)!);
}

function placeSelected(): void {
  const part = selected ?? nextOpenPart(state.a);
  if (!part) return;
  selected = part;
  const target = mountTargets(part)[0];
  seatPart(part, target?.id ?? null);
}

function pickGroup(groupId: string): void {
  const id = groupPickId(groupId, state.a);
  if (id) pickPart(id);
}

function beginDockDrag(groupId: string, event: PointerEvent): void {
  if (mode !== 'build') return;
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
  if (allInstalled(result.installed)) {
    unlocked = true;
    reframePending = true;
    viewport.reframeOverview();
    window.setTimeout(() => enterStunt(), 600);
  } else {
    continueGroupSelection(part);
  }
}

function instantBuild(): void {
  enterBuild();
  selected = null;
  justPlaced = null;
  unlocked = true;
  showHint('');
  setInstalled(ALL_INSTANCE_IDS);
  reframePending = true;
  viewport.reframeOverview();
}

function resetBench(): void {
  enterBuild();
  state = defaultState();
  selected = nextOpenPart([]);
  justPlaced = null;
  inspected = null;
  lastRemoved = null;
  pose = spawnPose();
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  unlocked = false;
  crashed = false;
  completed = false;
  labCert = null;
  viewport.clearTracks();
  viewport.restoreCarParts();
  showRemix(false);
  persist();
  paint();
  frameSelectedSeat();
}

function resetTune(): void {
  const fresh = defaultState();
  state = clampState({ ...state, p: { ...fresh.p } });
  persist();
  paint();
}

function enterStunt(): void {
  if (!unlocked && !allInstalled(state.a)) return;
  mode = 'stunt';
  driving = true;
  steerDirect = false;
  selected = null;
  inspected = null;
  dragging = null;
  crashed = false;
  completed = false;
  airborne = false;
  potatoes = potatoRack();
  bowled = 0;
  pose = spawnPose();
  viewport.restoreCarParts();
  viewport.resetStuntScene();
  viewport.setMode('stunt');
  lastTick = performance.now();
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
}

function enterLab(): void {
  if (!unlocked && !allInstalled(state.a)) return;
  mode = 'lab';
  driving = true;
  selected = null;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  labCert = null;
  labSlow = false;
  labLevers = { rpm: 0, wind: 0, ballast: 1 };
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = spawnPose();
  viewport.restoreCarParts();
  viewport.resetLabScene();
  viewport.setMode('lab');
  lastTick = performance.now();
  driveHandle = requestAnimationFrame(driveLoop);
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
  pose = spawnPose();
  viewport.restoreCarParts();
  viewport.setMode('tune');
  paint();
}

function enterBuild(): void {
  mode = 'build';
  driving = false;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  steerDirect = false;
  crashed = false;
  completed = false;
  labCert = null;
  state = clampState({ ...state, s: { ...state.s, steerInput: 0 } });
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = spawnPose();
  viewport.restoreCarParts();
  viewport.setMode('build');
  selected = nextOpenPart(state.a);
  paint();
  frameSelectedSeat();
}

function reassembleRetry(): void {
  viewport.restoreCarParts();
  viewport.resetStuntScene();
  crashed = false;
  completed = false;
  airborne = false;
  pose = spawnPose();
  potatoes = potatoRack();
  paint();
}

function tuneGeom() {
  return {
    wheelbase: state.p.wheelbase,
    trackWidth: state.p.trackWidth,
    maxSteer: state.p.maxSteer,
    wheelRadius: state.p.wheelRadius,
  };
}

function driveLoop(now: number): void {
  if (!driving) return;
  try {
    const rawDt = (now - lastTick) / 1000;
    const dt = Number.isFinite(rawDt) ? Math.min(0.05, Math.max(0, rawDt)) : 0.016;
    lastTick = Number.isFinite(now) ? now : lastTick;
    if (mode === 'lab') {
      stepLab(dt);
      paint();
      return;
    }
    if (crashed) {
      viewport.stepYardSale(dt);
      viewport.setCarPose(pose.x, pose.z, pose.yaw, 0);
      paint();
      return;
    }
    const braking = keys.has(' ') || throttle < 0;
    const keyPush = keys.has('w') || keys.has('arrowup') ? 1 : 0;
    const keyReverse = keys.has('s') || keys.has('arrowdown') ? 1 : 0;
    const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
    const drivePush = braking ? 0 : Math.max(0, throttle) || keyPush - keyReverse;
    if (steerDirect && !keySteer) {
      steerAngle = clampSteerAngle(steerAxis * state.p.maxSteer, state.p.maxSteer);
    } else {
      if (keySteer) steerDirect = false;
      steerAngle = stepSteerAngle(steerAngle, keySteer || steerAxis, state.p.maxSteer, dt);
    }
    steerAngle = clampSteerAngle(steerAngle, state.p.maxSteer);
    state = clampState({ ...state, s: { ...state.s, steerInput: steerAngle } });
    if (!completed) {
      pose = stepStuntPose(pose, dt, drivePush, steerAngle, tuneGeom(), airborne);
      if (shouldLaunch(pose) && !airborne) {
        airborne = true;
        launchX = pose.x;
        pose = { ...pose, vy: 42 + pose.speed * 0.22 };
      }
      if (airborne && pose.y <= 0.4 && pose.x > launchX + 20) {
        airborne = false;
        bestJump = Math.max(bestJump, jumpDistance(launchX, pose.x));
        if (onFarPad(pose.x, pose.z, pose.y)) {
          pose = { ...pose, y: 2.2, pitch: 0, roll: 0, vy: 0 };
          completed = true;
        }
      }
      const stepped = stepPotatoes(potatoes, pose, tuneGeom(), dt);
      potatoes = stepped.potatoes;
      bowled = stepped.bowled;
      viewport.stepStuntScene(dt, potatoes);
      viewport.setCarLift(pose.y, pose.pitch, pose.roll);
      if (crashFromPose(pose, tuneGeom())) {
        crashed = true;
        viewport.beginYardSale();
      }
    }
    persist();
    paint();
  } finally {
    if (driving) driveHandle = requestAnimationFrame(driveLoop);
  }
}

function stepLab(dt: number): void {
  const result = evaluateLab(labLevers, tuneGeom());
  viewport.stepLabScene(labSlow ? dt * 0.2 : dt, labLevers.rpm, labLevers.wind, labLevers.ballast);
  if (labSlow) viewport.stepYardSale(dt * 0.2);
  if (result.failed && !labSlow) {
    labSlow = true;
    viewport.beginYardSale({ firstPart: result.firstPartId, slow: true });
    window.setTimeout(() => {
      labCert = {
        rpm: peakRpm(labLevers),
        part: result.firstPart,
        ejected: Math.max(viewport.labEjected(), potatoesEjected(labLevers, tuneGeom())),
        ballast: Math.round(labLevers.ballast),
        verdict: result.verdict,
      };
      paint();
    }, 1000);
  }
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
    installed: mode === 'build' ? state.a : ALL_INSTANCE_IDS,
    selected,
    justPlaced,
    hovered,
    dragging,
    dragPoint,
    inspected,
    mode,
  });
  viewport.setCarPose(pose.x, pose.z, pose.yaw, mode === 'stunt' ? pose.roll : 0);
  if (mode === 'stunt') viewport.setCarLift(pose.y, pose.pitch, pose.roll);
  viewport.resize();
  const inspectedCopy = inspected
    ? { name: partLabel(inspected), note: partReadout(inspected).split(' — ')[1] ?? partReadout(inspected) }
    : null;
  const next = selected ?? nextOpenPart(state.a);
  syncChrome(chromeHost, state, mode, inspectedCopy, { steer: steerAngle, speed: pose.speed }, allInstalled(state.a), {
    placeLabel: next ? partLabel(next) : null,
    placeable: next ? canPlace(next, state.a).ok : false,
    cameraMoved: !reframePending && viewport.cameraMovedFromDefault(),
    unlocked: unlocked || allInstalled(state.a),
    crashed,
    completed,
    bowled,
    bestJump,
    labCert,
    labLevers,
  });
  document.body.dataset.mode = mode;
  document.body.dataset.installed = String(state.a.length);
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
    autoAssemble: () => instantBuild(),
    resetBench,
    enterDrive: () => enterStunt(),
    enterStunt,
    enterLab,
    enterBench: () => enterBuild(),
    enterBuild,
    enterTune,
    setDriveInput: (nextThrottle: number, nextSteer: number) => {
      throttle = nextThrottle;
      steerAxis = nextSteer;
      steerDirect = false;
    },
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
    seatSelected: () => placeSelected(),
    explainPart: (id: string) => (isInstanceId(id) ? partReadout(id) : ''),
    getReadout: () => (inspected ? partReadout(inspected) : ''),
    inspectPart: (id: string) => {
      if (isInstanceId(id)) inspectPart(id);
    },
    removeInspected,
    getInspected: () => inspected,
    getSteerAngle: () => steerAngle,
    getLookTarget: () => viewport.getLookTarget(),
    getCameraPosition: () => viewport.getCameraPosition(),
    getCameraUp: () => viewport.getCameraUp(),
    courseVisible: () => viewport.courseVisible(),
    courseScreenLayout: () => viewport.courseScreenLayout(),
    carScreenPoint: () => viewport.carScreenPoint(),
    crashActive: () => crashed,
    crashReport: () => Boolean(labCert),
    crashLeftovers: () => viewport.leakedMeshes(),
    scatteredCount: () => viewport.scatteredCount(),
    intactCarScreenBox: () => viewport.intactCarScreenBox(),
    stuntLandmarkScreen: () => viewport.stuntLandmarkScreen(),
    labEjected: () => viewport.labEjected(),
    startSafetyTest: () => enterLab(),
    endCrashTest: () => enterStunt(),
    instantBuild,
    reassembleRetry,
    setLabLevers: (next: LabLevers) => {
      labLevers = next;
      paint();
    },
    getLab: () => evaluateLab(labLevers, tuneGeom()),
    getLabCert: () => labCert,
    getStunt: () => ({ bowled, bestJump, crashed, completed }),
    setHeroCapture: (on: boolean) => {
      instantBuild();
      viewport.setHeroCapture(on);
      document.body.classList.toggle('hero-capture', on);
    },
    yardSale: () => {
      crashed = true;
      viewport.beginYardSale();
      paint();
    },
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
    if (mode !== 'build') return;
    reframePending = false;
    viewport.cancelCameraEase();
    const hit = viewport.pick(event.clientX, event.clientY);
    pointerDown = { x: event.clientX, y: event.clientY, id: hit.instanceId, at: performance.now() };
    if (!selected && hit.instanceId && isInstanceId(hit.instanceId) && !state.a.includes(hit.instanceId)) {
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
  if (mode !== 'build') return;
  const hit = viewport.pick(event.clientX, event.clientY);
  const moved = Math.hypot(dx, dy);
  const tap = moved < 10 && elapsed < 300;
  if (!tap) {
    if (dragged && moved >= 10 && !selected) seatDraggedPart(dragged, event.clientX, event.clientY);
    else paint();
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
  if (mode === 'stunt' && (key === ' ' || key.startsWith('arrow') || key === 'r')) {
    event.preventDefault();
    if (key === 'r') reassembleRetry();
  }
  if ((event.key === ' ' || event.key === 'Enter') && mode === 'build') {
    event.preventDefault();
    placeSelected();
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

window.addEventListener('hashchange', () => {
  const loaded = loadFromHash(window.location.hash);
  state = loaded.state;
  unlocked = unlocked || allInstalled(state.a);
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
if (selected) frameSelectedSeat();

declare global {
  interface Window {
    __KIT__?: Record<string, unknown> & {
      autoAssemble: () => void;
      resetBench: () => void;
      enterDrive: () => void;
      enterBench: () => void;
      enterTune: () => void;
      enterStunt: () => void;
      enterLab: () => void;
      instantBuild: () => void;
      setHeroCapture: (on: boolean) => void;
      getMode: () => LabMode;
      canvas: () => HTMLCanvasElement;
    };
  }
}
