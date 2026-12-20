import './styles.css';
import { car01 } from '../registry/builds/car-01/build';
import { solveAssembly } from './engine/assembly';
import {
  ALL_INSTANCE_IDS,
  canPlace,
  isInstanceId,
  mountTargets,
  tryPlace,
  type InstanceId,
} from './engine/build-flow';
import { runChecks } from './engine/checks';
import { adviseExperiment, stepDrive, type DrivePose } from './engine/experiment';
import { partReadout } from './engine/explain';
import { solveMotion } from './engine/motion';
import { clamp } from './engine/math';
import {
  clampState,
  defaultState,
  designParams,
  hashFromState,
  loadFromHash,
  shareUrl,
  type LabState,
} from './state/url';
import { Viewport, type LabMode } from './view/viewport';
import { mountChrome, syncChrome } from './ui/controls';
import { renderReadouts } from './ui/panels';
import { EXPORTERS } from './phase2/exporters';

const STORAGE_KEY = 'buildbench-car-01';

const viewportEl = document.querySelector<HTMLElement>('#viewport');
const chromeEl = document.querySelector<HTMLElement>('#chrome-root');
if (!viewportEl || !chromeEl) {
  throw new Error('Learning lab markup is missing a mount point');
}
const viewportHost: HTMLElement = viewportEl;
const chromeHost: HTMLElement = chromeEl;

const viewport = new Viewport(viewportHost);

let state = bootState();
let selected: InstanceId | null = null;
let justPlaced: string | null = null;
let hint = '';
let mode: LabMode = 'bench';
let driving = false;
let driveHandle = 0;
let lastTick = 0;
let rebuiltKey = '';
let pose: DrivePose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
let readout = '';
let note = 'Pick a part on the bench and slide it onto its seat.';
let throttle = 0;
let steerAxis = 0;
let manualOpen = false;
let tuneOpen = false;
let pointerDown: { x: number; y: number; id: string | null } | null = null;
let dragging: string | null = null;
const keys = new Set<string>();

mountChrome(chromeHost, {
  onParam: (key, value) => updateParam(key, value),
  onAutoAssemble: () => autoAssemble(),
  onResetBench: () => resetBench(),
  onDrive: () => enterDrive(),
  onBench: () => enterBench(),
  onCopy: () => void copyLink(),
  onManual: (open) => {
    manualOpen = open;
    paint();
  },
  onTune: (open) => {
    tuneOpen = open;
    paint();
  },
  onThrottle: (value) => {
    throttle = value;
  },
  onSteer: (value) => {
    steerAxis = value;
  },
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
  persist();
  paint();
}

function setInstalled(ids: readonly string[]): void {
  state = clampState({ ...state, a: ids as LabState['a'] });
  persist();
  paint();
}

function pickPart(id: string): void {
  if (!isInstanceId(id) || state.a.includes(id)) return;
  selected = id;
  const ready = canPlace(id, state.a);
  showHint(ready.ok ? `Slide the ${id.replace('-', ' ')} onto its seat.` : (ready.hint ?? ''));
  paint();
}

function seatPart(part: string, targetId: string | null): void {
  if (!isInstanceId(part)) return;
  if (!targetId) {
    const ready = canPlace(part, state.a);
    showHint(ready.ok ? 'Slide this piece onto its matching seat.' : (ready.hint ?? 'That part cannot seat yet.'));
    if (!ready.ok) pulseMissing(part);
    return;
  }
  const ready = canPlace(part, state.a);
  if (!ready.ok) {
    showHint(ready.hint ?? 'That part cannot seat yet.');
    pulseMissing(part);
    return;
  }
  const result = tryPlace(part, targetId, state.a);
  if (!result.ok) {
    showHint(result.hint ?? 'That part cannot seat there yet.');
    pulseMissing(part);
    return;
  }
  justPlaced = part;
  selected = null;
  showHint('');
  setInstalled(result.installed);
}

function autoAssemble(): void {
  enterBench();
  selected = null;
  justPlaced = null;
  showHint('');
  setInstalled(ALL_INSTANCE_IDS);
}

function resetBench(): void {
  enterBench();
  state = defaultState();
  selected = null;
  justPlaced = null;
  pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
  viewport.clearTracks();
  showRemix(false);
  showHint('The kit is unboxed on the bench. Pick up a part to begin.');
  persist();
  paint();
}

function enterDrive(): void {
  mode = 'drive';
  driving = true;
  viewport.setMode('drive');
  lastTick = performance.now();
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
}

function enterBench(): void {
  mode = 'bench';
  driving = false;
  throttle = 0;
  steerAxis = 0;
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = { x: 0, z: 0, yaw: 0, travel: 0, speed: 0 };
  viewport.setMode('bench');
  viewport.setCarPose(0, 0, 0, 0);
  paint();
}

function driveLoop(now: number): void {
  if (!driving) return;
  const dt = Math.min(0.05, (now - lastTick) / 1000);
  lastTick = now;
  const keyPush = keys.has('w') || keys.has(' ') || keys.has('arrowup') ? 1 : 0;
  const keyReverse = keys.has('s') || keys.has('arrowdown') ? 1 : 0;
  const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
  const drivePush = throttle || (keyPush - keyReverse);
  const driveBrake = 0;
  const steer = clamp((steerAxis || keySteer) * state.p.maxSteer, -state.p.maxSteer, state.p.maxSteer);
  state = clampState({ ...state, s: { ...state.s, steerInput: steer } });
  const params = designParams(state);
  const assembly = solveAssembly(car01, params);
  const motion = solveMotion(car01, params, { rollDistance: pose.travel, steerInput: steer }, assembly, state.a);
  const checks = runChecks(motion, params, assembly);
  const advice = adviseExperiment(state.a, checks, params, steer);
  note = advice.note;
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    pose = stepDrive(pose, dt, advice, state.p.wheelbase, steer, drivePush, now / 1000, driveBrake);
  } else if (drivePush) {
    pose = { ...pose, travel: pose.travel + drivePush * 30, speed: drivePush * 30 };
  }
  viewport.recordTracks(params, state.a);
  persist();
  paint();
  if (driving) driveHandle = requestAnimationFrame(driveLoop);
}

async function copyLink(): Promise<void> {
  const url = shareUrl(state, `${window.location.origin}/`);
  try {
    await navigator.clipboard.writeText(url);
    setCopyStatus('Link copied.');
  } catch {
    setCopyStatus(url);
  }
}

function setCopyStatus(text: string): void {
  const el = document.querySelector<HTMLElement>('#copy-status');
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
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
    { rollDistance: pose.travel || state.s.rollScrub, steerInput: state.s.steerInput },
    assembly,
    state.a,
  );
  const checks = runChecks(motion, params, assembly);
  if (mode !== 'drive') {
    note = 'Pick a part on the bench and slide it onto its seat.';
  }
  viewport.apply(car01, params, motion, state.step, {
    installed: state.a,
    selected,
    justPlaced,
    mode,
  });
  const advice = adviseExperiment(state.a, checks, params, state.s.steerInput);
  viewport.setCarPose(pose.x, pose.z, pose.yaw, mode === 'drive' ? advice.lean : 0);
  viewport.resize();
  syncChrome(chromeHost, state, mode, note, manualOpen, tuneOpen, readout);
  renderReadouts(motion, state);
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
    exporters: EXPORTERS.length,
    pickPart,
    seatPart,
    autoAssemble,
    resetBench,
    enterDrive,
    enterBench,
    setDriveInput: (nextThrottle: number, nextSteer: number) => {
      throttle = nextThrottle;
      steerAxis = nextSteer;
    },
    openManual: (open: boolean) => {
      manualOpen = open;
      paint();
    },
    getHint: () => hint,
    getNote: () => note,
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
    seatWorld: (id: string) => viewport.seatWorld(id),
    seatSelected: () => {
      if (!selected) return;
      const target = mountTargets(selected)[0];
      seatPart(selected, target?.id ?? null);
    },
    explainPart: (id: string) => {
      if (!isInstanceId(id)) return '';
      readout = partReadout(id);
      paint();
      return readout;
    },
    getReadout: () => readout,
  };
}

const canvasHost = viewport.canvas();
canvasHost.addEventListener('pointerdown', (event) => {
  const hit = viewport.pick(event.clientX, event.clientY);
  pointerDown = { x: event.clientX, y: event.clientY, id: hit.instanceId };
  if (mode === 'bench' && hit.instanceId && isInstanceId(hit.instanceId) && !state.a.includes(hit.instanceId)) {
    dragging = hit.instanceId;
    viewport.setOrbitEnabled(false);
    pickPart(hit.instanceId);
  }
});
canvasHost.addEventListener('pointermove', (event) => {
  const hit = viewport.pick(event.clientX, event.clientY);
  if (hit.instanceId && isInstanceId(hit.instanceId)) {
    const next = partReadout(hit.instanceId);
    if (next !== readout) {
      readout = next;
      syncChrome(chromeHost, state, mode, note, manualOpen, tuneOpen, readout);
    }
  }
});
canvasHost.addEventListener('pointerup', (event) => {
  if (!pointerDown) return;
  const dx = event.clientX - pointerDown.x;
  const dy = event.clientY - pointerDown.y;
  const dragged = dragging;
  pointerDown = null;
  dragging = null;
  viewport.setOrbitEnabled(true);
  const hit = viewport.pick(event.clientX, event.clientY);
  if (hit.instanceId && isInstanceId(hit.instanceId)) {
    readout = partReadout(hit.instanceId);
    syncChrome(chromeHost, state, mode, note, manualOpen, tuneOpen, readout);
  }
  if (mode !== 'bench') return;
  if (Math.hypot(dx, dy) > 6) {
    if (dragged && selected === dragged) {
      const seat = hit.seatId ?? inferSeat(selected, hit.instanceId) ?? nearestSeat(selected);
      seatPart(selected, seat);
    }
    return;
  }
  if (hit.instanceId && state.a.includes(hit.instanceId as InstanceId) && !selected) {
    unseatPart(hit.instanceId as InstanceId);
    return;
  }
  if (hit.instanceId && !state.a.includes(hit.instanceId as InstanceId)) {
    pickPart(hit.instanceId);
    return;
  }
  if (selected) {
    const seat = hit.seatId ?? inferSeat(selected, hit.instanceId);
    seatPart(selected, seat);
  }
});

function nearestSeat(part: InstanceId): string | null {
  const targets = mountTargets(part);
  return targets[0]?.id ?? null;
}

function pulseMissing(part: InstanceId): void {
  const missing = canPlace(part, state.a);
  if (missing.ok) return;
  const need = part === 'wheel-rl' || part === 'wheel-rr' ? 'rear-axle'
    : part.startsWith('clip-') ? (part === 'clip-1' ? 'wheel-rl' : part === 'clip-2' ? 'wheel-rr' : part === 'clip-3' ? 'wheel-fl' : part === 'clip-4' ? 'wheel-fr' : part === 'clip-5' ? 'kingpin-l' : 'kingpin-r')
    : part.startsWith('link-') ? 'rack'
    : part === 'steer-pinion' || part === 'rack' || part.startsWith('kingpin') || part === 'rear-axle' ? 'chassis'
    : part.startsWith('knuckle') ? (part.endsWith('l') ? 'kingpin-l' : 'kingpin-r')
    : part.startsWith('wheel-f') ? (part.endsWith('l') ? 'knuckle-l' : 'knuckle-r')
    : 'chassis';
  viewport.pulsePart(need);
}

function unseatPart(id: InstanceId): void {
  if (id === 'chassis') return;
  setInstalled(state.a.filter((item) => item !== id));
  selected = id;
  showHint(partReadout(id));
}

function inferSeat(part: InstanceId, hostId: string | null): string | null {
  if (!hostId) return null;
  const targets = mountTargets(part);
  const match = targets.find((target) => target.instance === hostId);
  return match?.id ?? null;
}

window.addEventListener('keydown', (event) => {
  keys.add(event.key.toLowerCase());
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

paint();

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
      setDriveInput: (throttle: number, steer: number) => void;
      openManual: (open: boolean) => void;
      getHint: () => string;
      getNote: () => string;
      getMode: () => 'bench' | 'drive';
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
      seatWorld: (id: string) => [number, number, number] | null;
      seatSelected: () => void;
      explainPart: (id: string) => string;
      getReadout: () => string;
    };
  }
}
