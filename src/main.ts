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
  openLessonStep,
  placedGroupSummary,
  stepCaption,
  subsystemCompletedBy,
  tryPlace,
  type InstanceId,
  type SubsystemAnim,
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
import { createKart, stepKart, type KartState } from './engine/kart';
import { projectRoad, roadSamples, roadSpawn, TREAD_LIFT, type RoadPose } from './engine/road';

const STORAGE_KEY = 'buildbench-car-01';
const ANIM_MS = 1500;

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
let groupFocus: string | null = null;
let dragging: InstanceId | null = null;
let dragPoint: THREE.Vector3 | null = null;
let hint = '';
let mode: LabMode = 'build';
let driving = false;
let driveHandle = 0;
let lastTick = 0;
let rebuiltKey = '';
let pose: RoadPose = spawnPose();
let kart: KartState = createKart(0);
let throttle = 0;
let driftButton = false;
let pedalGas = false;
let pedalBrake = false;
let steerAxis = 0;
let steerDirect = false;
let steerAngle = 0;
let lastRemoved: InstanceId[] | null = null;
let pointerDown: { x: number; y: number; id: string | null; at: number } | null = null;
let lastEmptyTap = 0;
let dragFromDock = false;
let reframePending = false;
let unlocked = allInstalled(state.a);
let crashed = false;
let completed = false;
let driveHintUntil = 0;
let buildAnim: { name: SubsystemAnim; started: number; ms: number } | null = null;
let buildAnimHandle = 0;
const keys = new Set<string>();

function spawnPose(): RoadPose {
  return roadSpawn(tuneGeom());
}

function freshKart(from = pose): KartState {
  return createKart(projectRoad(from.x, from.z).s);
}

function pushKartFeel(): void {
  viewport.setKartFeel({
    lookAhead: kart.lookAhead,
    fovKick: kart.fovKick,
    roll: kart.roll,
    hopMm: kart.hopMm,
    extend: kart.hopMm / 12,
    compress: Math.max(kart.landPulse, kart.curbPulse),
    spark: kart.spark,
    dust: kart.dust,
  });
}

function isMobileUi(): boolean {
  return window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
}

function seatRadius(): number {
  return isMobileUi() ? 48 : 28;
}

mountChrome(chromeHost, {
  onResetBench: () => {
    if (mode === 'drive') resetDriveLine();
    else resetBench();
  },
  onDrive: () => enterDrive(),
  onBuild: () => enterBuild(),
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
  onDrift: (held) => {
    driftButton = held;
  },
  onPedals: (gas, brake) => {
    pedalGas = gas;
    pedalBrake = brake;
  },
  onPlace: () => placeSelected(),
  onReframe: () => {
    reframePending = true;
    if (mode === 'build' && allInstalled(state.a)) viewport.frameFinishedCar();
    else viewport.reframe();
    paint();
  },
  onReassemble: () => reassembleRetry(),
  onRunAgain: () => enterDrive(),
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
  const step = openLessonStep(state.a);
  if (!step) return;
  let installed = state.a;
  let last: InstanceId | null = null;
  for (const raw of step.add) {
    if (!isInstanceId(raw) || installed.includes(raw)) continue;
    const id = raw;
    const target = mountTargets(id)[0];
    const result = tryPlace(id, target?.id ?? '', installed);
    if (!result.ok) {
      showHint(result.hint ?? 'That part cannot seat yet.');
      paint();
      return;
    }
    installed = result.installed;
    last = id;
  }
  justPlaced = last;
  selected = null;
  inspected = null;
  groupFocus = null;
  showHint('');
  setInstalled(installed);
  const anim = last ? subsystemCompletedBy(last, installed) : null;
  if (anim) startSubsystemAnim(anim, anim === 'hero' ? 1200 : ANIM_MS);
  if (allInstalled(installed)) {
    unlocked = true;
    reframePending = true;
    viewport.setFinishedFrame(true);
  } else {
    const next = nextOpenPart(installed);
    if (next) pickPart(next);
  }
}

function pickGroup(groupId: string): void {
  const id = groupPickId(groupId, state.a);
  if (id) {
    groupFocus = null;
    pickPart(id);
    return;
  }
  const summary = placedGroupSummary(groupId);
  if (!summary) return;
  const fitted = TRAY_GROUPS.find((group) => group.id === groupId)?.instances.every((part) => state.a.includes(part));
  if (!fitted) return;
  inspected = null;
  selected = null;
  groupFocus = groupFocus === groupId ? null : groupId;
  paint();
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
  const subsystem = subsystemCompletedBy(part, result.installed);
  if (subsystem) startSubsystemAnim(subsystem);
  if (allInstalled(result.installed)) {
    unlocked = true;
    reframePending = true;
    viewport.setFinishedFrame(true);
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
  viewport.frameFinishedCar();
}

function resetBench(): void {
  enterBuild();
  state = defaultState();
  selected = nextOpenPart([]);
  justPlaced = null;
  inspected = null;
  groupFocus = null;
  lastRemoved = null;
  pose = spawnPose();
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  unlocked = false;
  crashed = false;
  completed = false;
  stopSubsystemAnim();
  viewport.clearTracks();
  viewport.restoreCarParts();
  viewport.setFinishedFrame(false);
  showRemix(false);
  persist();
  paint();
  frameSelectedSeat();
}

function enterDrive(): void {
  if (!unlocked && !allInstalled(state.a)) return;
  mode = 'drive';
  driving = true;
  steerDirect = false;
  selected = null;
  inspected = null;
  groupFocus = null;
  dragging = null;
  crashed = false;
  completed = false;
  pose = spawnPose();
  kart = freshKart();
  driftButton = false;
  pedalGas = false;
  pedalBrake = false;
  stopSubsystemAnim();
  viewport.restoreCarParts();
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.clearHeroOrbit();
  viewport.setMode('drive');
  driveHintUntil = performance.now() + 3600;
  lastTick = performance.now();
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
}

function enterBuild(): void {
  mode = 'build';
  driving = false;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  steerDirect = false;
  driftButton = false;
  pedalGas = false;
  pedalBrake = false;
  crashed = false;
  completed = false;
  state = clampState({ ...state, s: { ...state.s, steerInput: 0 } });
  if (driveHandle) cancelAnimationFrame(driveHandle);
  driveHandle = 0;
  pose = spawnPose();
  kart = freshKart();
  viewport.restoreCarParts();
  viewport.setWheelPlants({ fl: 0, fr: 0, rl: 0, rr: 0 });
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.clearHeroOrbit();
  viewport.setMode('build');
  selected = nextOpenPart(state.a);
  persist();
  paint();
  if (allInstalled(state.a)) viewport.frameFinishedCar();
  else frameSelectedSeat();
}

function resetDriveLine(): void {
  pose = spawnPose();
  kart = freshKart();
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  driftButton = false;
  pedalGas = false;
  pedalBrake = false;
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  pushKartFeel();
  viewport.clearHeroOrbit();
  paint();
}

function reassembleRetry(): void {
  resetDriveLine();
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
    let remaining = Number.isFinite(rawDt) ? Math.min(0.25, Math.max(0, rawDt)) : 0.016;
    lastTick = Number.isFinite(now) ? now : lastTick;
    if (crashed) {
      viewport.stepYardSale(Math.min(0.05, remaining || 0.016));
      viewport.setCarPose(pose.x, pose.z, pose.yaw, 0);
      paint();
      return;
    }
    const keyGas = keys.has('w') || keys.has('arrowup');
    const keyBrake = keys.has('s') || keys.has('arrowdown');
    const keyDrift = keys.has(' ') || keys.has('shift');
    const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
    const gasDown = pedalGas || keyGas || throttle > 0;
    const brakeDown = pedalBrake || keyBrake;
    while (remaining > 0) {
      const dt = Math.min(0.05, remaining);
      remaining -= dt;
      if (steerDirect && !keySteer) {
        steerAngle = clampSteerAngle(steerAxis * state.p.maxSteer, state.p.maxSteer);
      } else if (keySteer) {
        steerDirect = false;
        steerAngle = clampSteerAngle(keySteer * state.p.maxSteer, state.p.maxSteer);
      } else {
        steerAngle = stepSteerAngle(steerAngle, steerAxis, state.p.maxSteer, dt);
      }
      steerAngle = clampSteerAngle(steerAngle, state.p.maxSteer);
      state = clampState({ ...state, s: { ...state.s, steerInput: steerAngle } });
      const drift = driftButton || keyDrift || (gasDown && brakeDown && Math.abs(steerAngle) > 4);
      const drivePush = drift ? 1 : brakeDown ? Math.min(-0.35, throttle < 0 ? throttle : -1) : Math.max(0, throttle) || (keyGas ? 1 : 0);
      const stepped = stepKart(pose, kart, dt, { throttle: drivePush, steerDeg: steerAngle, drift, maxSteer: state.p.maxSteer }, tuneGeom());
      pose = stepped.pose;
      kart = stepped.kart;
      viewport.setWheelPlants(pose.plants);
      viewport.setBrake(drift ? (brakeDown ? 0.28 : 0) : brakeDown ? Math.min(1, Math.abs(drivePush)) : 0);
    }
    pushKartFeel();
    paint();
  } finally {
    if (driving) driveHandle = requestAnimationFrame(driveLoop);
  }
}

function startSubsystemAnim(name: SubsystemAnim, ms = ANIM_MS): void {
  buildAnim = { name, started: performance.now(), ms };
  paint();
  if (!buildAnimHandle) buildAnimHandle = requestAnimationFrame(buildAnimLoop);
}

function stopSubsystemAnim(): void {
  buildAnim = null;
  if (buildAnimHandle) cancelAnimationFrame(buildAnimHandle);
  buildAnimHandle = 0;
}

function animProgress(): number {
  if (!buildAnim) return 0;
  return Math.min(1, (performance.now() - buildAnim.started) / buildAnim.ms);
}

function animMotion(): { steerInput: number; rollDistance: number } {
  if (!buildAnim || mode !== 'build') {
    viewport.setSpringPulse(0);
    if (mode !== 'drive') viewport.setBrake(0);
    return { steerInput: mode === 'drive' ? state.s.steerInput : 0, rollDistance: pose.travel || state.s.rollScrub };
  }
  const progress = animProgress();
  const wave = Math.sin(progress * Math.PI * 2);
  if (buildAnim.name === 'suspension') {
    viewport.setSpringPulse(0.35 + 0.65 * Math.abs(wave));
    viewport.clearHeroOrbit();
    return { steerInput: 0, rollDistance: 0 };
  }
  viewport.setSpringPulse(0);
  if (buildAnim.name === 'drivetrain') {
    viewport.setBrake(0);
    viewport.clearHeroOrbit();
    return { steerInput: 0, rollDistance: progress * 520 };
  }
  if (buildAnim.name === 'steering') {
    viewport.setBrake(0);
    viewport.clearHeroOrbit();
    return { steerInput: wave * state.p.maxSteer * 0.85, rollDistance: 0 };
  }
  if (buildAnim.name === 'brakes') {
    const clamping = progress > 0.42;
    viewport.setBrake(clamping ? (progress - 0.42) / 0.58 : 0);
    viewport.clearHeroOrbit();
    return { steerInput: 0, rollDistance: clamping ? 230 : progress * 560 };
  }
  viewport.setBrake(0);
  viewport.orbitHero(progress);
  return { steerInput: Math.sin(progress * Math.PI) * 16, rollDistance: progress * 120 };
}

function buildAnimLoop(): void {
  if (!buildAnim || mode !== 'build') {
    buildAnimHandle = 0;
    return;
  }
  paint();
  if (animProgress() >= 1) {
    const finishedHero = buildAnim.name === 'hero';
    buildAnim = null;
    buildAnimHandle = 0;
    if (finishedHero) viewport.frameFinishedCar();
    paint();
    return;
  }
  buildAnimHandle = requestAnimationFrame(buildAnimLoop);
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
  groupFocus = null;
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
  const motionInput = animMotion();
  const motion = solveMotion(car01, params, motionInput, assembly, state.a);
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
  if (mode === 'drive') viewport.setWheelPlants(pose.plants);
  viewport.setCarPose(pose.x, pose.z, pose.yaw, mode === 'drive' ? pose.roll : 0, mode === 'drive' ? pose.y : 0);
  viewport.resize();
  const groupCopy = groupFocus ? placedGroupSummary(groupFocus) : null;
  const inspectedCopy = groupCopy
    ?? (inspected
      ? { name: partLabel(inspected), note: partReadout(inspected).split(' — ')[1] ?? partReadout(inspected) }
      : null);
  const next = selected ?? nextOpenPart(state.a);
  syncChrome(chromeHost, state, mode, inspectedCopy, { steer: steerAngle, speed: pose.speed }, allInstalled(state.a), {
    placeLabel: next ? partLabel(next) : null,
    placeable: next ? canPlace(next, state.a).ok : false,
    cameraMoved: !reframePending && viewport.cameraMovedFromDefault(),
    unlocked: unlocked || allInstalled(state.a),
    inspectActions: Boolean(inspected),
    keyHint: mode === 'drive' && performance.now() < driveHintUntil,
    lap: { lap: kart.lap, time: kart.lapTime, best: kart.best },
    boost: kart.boost > 0,
    crashed,
    completed,
    bowled: 0,
    bestJump: 0,
  });
  document.body.dataset.mode = mode;
  document.body.dataset.installed = String(state.a.length);
  justPlaced = null;

  const debug = {
    getCaption: () => stepCaption(state.a),
    getStep: () => nextOpenPart(state.a),
    getAnimation: () => ({
      name: buildAnim?.name ?? null,
      progress: animProgress(),
      active: Boolean(buildAnim),
    }),
  };
  window.__BUILDBENCH_DEBUG__ = debug;

  window.__KIT__ = {
    getState: () => state,
    getChecks: () => checks,
    getMotion: () => motion,
    encode: () => hashFromState(state),
    canvas: () => viewport.canvas(),
    exporters: 0,
    pickPart,
    seatPart,
    autoAssemble: () => instantBuild(),
    resetBench,
    enterDrive,
    enterStunt: () => enterDrive(),
    enterBench: () => enterBuild(),
    enterBuild,
    setDriveInput: (nextThrottle: number, nextSteer: number) => {
      throttle = nextThrottle;
      steerAxis = nextSteer;
      steerDirect = false;
    },
    setDriftHeld: (held: boolean) => {
      driftButton = held;
    },
    getKart: () => kart,
    frameDriveAt: (distance: number) => {
      let best = roadSamples()[0];
      if (!best) return;
      for (const sample of roadSamples()) {
        if (Math.abs(sample.s - distance) < Math.abs(best.s - distance)) best = sample;
      }
      pose = {
        ...pose,
        x: best.x,
        z: best.z,
        y: best.height + TREAD_LIFT,
        yaw: Math.atan2(best.tz, best.tx),
        speed: 0,
      };
      kart = { ...kart, s: best.s, lapArmed: best.s > 280 };
      pushKartFeel();
      paint();
    },
    getHint: () => hint,
    getNote: () => '',
    getMode: () => mode,
    isDriving: () => driving,
    portScreenPoint: (id: string) => viewport.portScreenPoint(id),
    partScreenPoint: (id: string) => viewport.partScreenPoint(id),
    partWorldPoint: (id: string) => viewport.partWorldPoint(id),
    wheelWorldVertices: (id: string) => viewport.wheelWorldVertices(id),
    getPose: () => pose,
    fitAudit: () => viewport.fitAudit(),
    roadContact: () => viewport.roadContact(),
    roadSummary: () => viewport.roadSummary(),
    mechanismSample: () => viewport.mechanismSample(),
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
    crashLeftovers: () => viewport.leakedMeshes(),
    scatteredCount: () => viewport.scatteredCount(),
    intactCarScreenBox: () => viewport.intactCarScreenBox(),
    stuntLandmarkScreen: () => viewport.stuntLandmarkScreen(),
    instantBuild,
    reassembleRetry,
    getStunt: () => ({ bowled: 0, bestJump: 0, crashed, completed }),
    getDrive: () => ({ bowled: 0, bestJump: 0, crashed, completed }),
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
    getCaption: () => stepCaption(state.a),
    getAnimation: () => debug.getAnimation(),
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
  if (mode === 'drive' && (key === ' ' || key.startsWith('arrow') || key === 'r')) {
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
      enterStunt: () => void;
      instantBuild: () => void;
      setHeroCapture: (on: boolean) => void;
      getMode: () => LabMode;
      canvas: () => HTMLCanvasElement;
    };
    __BUILDBENCH_DEBUG__?: {
      getCaption: () => string;
      getStep: () => string | null;
      getAnimation: () => { name: string | null; progress: number; active: boolean };
    };
  }
}
