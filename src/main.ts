import './styles.css';
import { car01 } from '../registry/builds/car-01/build';
import { solveAssembly } from './engine/assembly';
import {
  ALL_INSTANCE_IDS,
  allInstalled,
  isInstanceId,
  nextOpenPart,
  stepCaption,
  type InstanceId,
} from './engine/build-flow';
import { CARDS, currentStep, isCardId, type CardId, type StepMove } from './engine/build-steps';
import { runChecks } from './engine/checks';
import { partReadout } from './engine/explain';
import { clickInstalledPart } from './engine/inspect';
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
import { mountChrome, setCardPictures, syncChrome } from './ui/controls';
import { partLabel } from './engine/build-flow';
import { startFall, stepFall, type Fall } from './engine/fall';
import { createKart, stepKart, type KartState } from './engine/kart';
import { projectRoad, roadSamples, roadSpawn, TREAD_LIFT, type RoadPose } from './engine/road';
import {
  driveOffThrottle,
  HANDOVER_GO_MS,
  HANDOVER_LIVE_MS,
  HANDOVER_REDUCED_MS,
  handoverPhase,
  landingBounce,
  launchLean,
  prefersReducedMotion,
  type HandoverPhase,
} from './engine/handover';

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
/** Wrong cards tried on this step. After two, the right one starts to hop. */
let misses = 0;
/** The right card hops to show that it wants a tap. */
let pointed = false;
let tryUntil = 0;
let justPlaced: string[] | null = null;
let hovered: string | null = null;
let inspected: InstanceId | null = null;
let mode: LabMode = 'build';
let driving = false;
let driveHandle = 0;
let lastTick = 0;
let rebuiltKey = '';
let pose: RoadPose = spawnPose();
let kart: KartState = createKart(0);
let throttle = 0;
let pedalBrake = false;
let steerAxis = 0;
let steerDirect = false;
let steerAngle = 0;
let pointerDown: { x: number; y: number; id: string | null; at: number } | null = null;
let lastEmptyTap = 0;
let reframePending = false;
let unlocked = allInstalled(state.a);
let crashed = false;
let completed = false;
let driveHintHideAt = 0;
let buildAnim: { name: StepMove; started: number } | null = null;
let buildAnimHandle = 0;
let handoverStarted = 0;
let handoverBegan = 0;
let handoverHandle = 0;
let handoverDone = false;
let handoverSkipped = false;
let handoverReduced = false;
let handoverLiveAt = 0;
let handoverSkipAt = 0;
let handoverTimer = 0;
let takeoverTimer = 0;
let handoverHold = false;
let handoverHeldElapsed = 0;
let driveWarmed = false;
let controlsEntering = false;
const keys = new Set<string>();

function spawnPose(): RoadPose {
  return roadSpawn(tuneGeom());
}

function freshKart(from = pose): KartState {
  return createKart(projectRoad(from.x, from.z).s);
}

const calmMotion = prefersReducedMotion();

let fall: Fall | null = null;

/** Every way of putting the car back on the road also ends a fall that is under way. */
function endFall(): void {
  fall = null;
  viewport.setFall(null);
  viewport.setLean(0);
  lean = 0;
  leanSpeed = 0;
}

/** A fresh run from the start line. The best lap stays. */
function restartRun(): void {
  pose = spawnPose();
  kart = { ...freshKart(), best: kart.best };
  viewport.setWheelPlants(pose.plants);
}

function goOverEdge(): void {
  if (calmMotion) {
    restartRun();
    endFall();
    viewport.setMode('drive');
    return;
  }
  fall = startFall(pose, state.p.trackWidth);
  viewport.setFall(fall);
}

function stepOverEdge(dt: number): void {
  if (!fall) return;
  const before = fall.phase;
  fall = stepFall(fall, dt, spawnPose());
  if (fall.phase === 'rebuilding' && before !== 'rebuilding') restartRun();
  if (fall.phase === 'done') {
    endFall();
    return;
  }
  // The wheels keep turning in the air.
  const travel = pose.travel + (fall.phase === 'rebuilding' ? 0 : pose.speed * dt);
  pose = { ...pose, x: fall.x, y: fall.y, z: fall.z, yaw: fall.yaw, roll: fall.roll, travel };
  viewport.setFall(fall);
  viewport.setLean(0);
}

function pushKartFeel(): void {
  viewport.setKartFeel({
    lookAhead: kart.lookAhead,
    fovKick: calmMotion ? 0 : kart.fovKick,
    roll: kart.roll,
    hopMm: kart.hopMm,
    extend: kart.hopMm / 12,
    compress: Math.max(kart.landPulse, kart.curbPulse),
    spark: kart.spark,
    dust: kart.dust,
  });
}

mountChrome(chromeHost, {
  onResetBench: () => {
    if (mode === 'drive') resetDriveLine();
    else resetBench();
  },
  onDrive: () => {
    if (handoverRunning()) skipHandover(false);
    else enterDrive();
  },
  onBuild: () => enterBuild(),
  onPickCard: (id) => pickCard(id),
  onSwipeCards: () => {
    pointed = true;
    paint();
  },
  onSteer: (value) => {
    steerAxis = value;
  },
  onSteerDirect: (direct) => {
    steerDirect = direct;
  },
  onThrottle: (value) => {
    throttle = value;
  },
  onPedals: (_gas, brake) => {
    pedalBrake = brake;
  },
  onReframe: () => {
    reframePending = true;
    if (mode === 'build' && allInstalled(state.a)) viewport.frameFinishedCar();
    else viewport.reframe();
    paint();
  },
  onReassemble: () => reassembleRetry(),
  onRunAgain: () => enterDrive(),
});
viewport.setFreeSpace(() => {
  const headline = chromeHost.querySelector('.brand-title')?.getBoundingClientRect();
  const header = chromeHost.querySelector('.top-bar')?.getBoundingClientRect();
  // The headline collapses to a dot on phones, where the header is the lower edge.
  const top = headline && headline.height > 2 ? headline.bottom : header?.bottom ?? 0;
  const tray = chromeHost.querySelector('#parts-dock')?.getBoundingClientRect();
  const trayRoom = tray && tray.height > 0 ? window.innerHeight - tray.top + (window.innerHeight < 480 ? 12 : 44) : 40;
  return { top: top + 14, bottom: window.innerHeight - trayRoom };
});
viewport.setOnOwnView((own) => {
  document.body.dataset.view = own ? 'own' : 'framed';
});
viewport.setOnCameraIdle(() => {
  if (mode !== 'drive') paint();
});

/** Every visit starts at the first part. A shared link still brings its own car settings. */
function bootState(): LabState {
  const loaded = loadFromHash(window.location.hash);
  if (loaded.notice) showNotice(loaded.notice);
  if (loaded.shared) showRemix(true);
  return { ...defaultState(), p: loaded.state.p };
}

function setInstalled(ids: readonly string[]): void {
  state = clampState({ ...state, a: ids as LabState['a'] });
  unlocked = unlocked || allInstalled(state.a);
  paint();
}

/** One tap puts the right part on. A wrong one is tried on the car, which shakes it off. */
function pickCard(id: string): void {
  const step = currentStep(state.a);
  if (!step || !isCardId(id) || mode !== 'build' || handoverRunning()) return;
  inspected = null;
  if (id !== step.card) {
    tryWrongCard(id, step.spots);
    return;
  }
  misses = 0;
  pointed = false;
  tryUntil = 0;
  viewport.stopTrying();
  say(`${CARDS[id].label} on.`);
  const added = step.parts.filter((part) => !state.a.includes(part));
  justPlaced = added;
  const installed = [...state.a, ...added] as LabState['a'];
  if (allInstalled(installed)) {
    unlocked = true;
    reframePending = true;
    viewport.setFinishedFrame(true);
    state = clampState({ ...state, a: installed });
    startHandover();
    return;
  }
  setInstalled(installed);
  if (step.move) startStepMove(step.move);
}

function tryWrongCard(id: CardId, spots: readonly InstanceId[]): void {
  // Fast tapping doesn't cut a tryout short.
  if (performance.now() < tryUntil) return;
  tryUntil = performance.now() + 800;
  misses += 1;
  const { label, looks, big } = CARDS[id];
  say(`${label} won't stay on there.`);
  viewport.tryWrong(looks, big ? spots.slice(0, 1) : spots);
  paint();
}

/** For screen readers. Everyone else sees it happen. */
function say(text: string): void {
  const el = document.querySelector<HTMLElement>('#build-says');
  if (el) el.textContent = text;
}

/** Seats every part at once. Only the test scripts use it, through `__KIT__`. */
function instantBuild(): void {
  const alreadyDone = handoverDone && allInstalled(state.a);
  stopHandover(false);
  enterBuild();
  justPlaced = null;
  unlocked = true;
  state = clampState({ ...state, a: ALL_INSTANCE_IDS as unknown as LabState['a'] });
  reframePending = true;
  viewport.setFinishedFrame(true);
  if (alreadyDone) {
    viewport.frameFinishedCar();
    paint();
    return;
  }
  startHandover();
}

function resetBench(): void {
  enterBuild();
  misses = 0;
  pointed = false;
  tryUntil = 0;
  viewport.stopTrying();
  state = defaultState();
  justPlaced = null;
  inspected = null;
  pose = spawnPose();
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  unlocked = false;
  crashed = false;
  completed = false;
  stopStepMove();
  stopHandover(false);
  handoverDone = false;
  handoverHold = false;
  handoverBegan = 0;
  handoverLiveAt = 0;
  viewport.clearTracks();
  viewport.restoreCarParts();
  viewport.showBuildCues();
  viewport.setFinishedFrame(false);
  showRemix(false);
  paint();
}

function handoverRunning(): boolean {
  return Boolean(handoverHandle) && !handoverDone;
}

function handoverElapsed(): number {
  if (handoverHold) return handoverHeldElapsed;
  return handoverStarted ? performance.now() - handoverStarted : 0;
}

function holdHandover(on: boolean): void {
  if (on) {
    if (!handoverRunning() || handoverHold) return;
    handoverHeldElapsed = handoverElapsed();
    handoverHold = true;
    if (handoverTimer) window.clearTimeout(handoverTimer);
    handoverTimer = 0;
    return;
  }
  if (!handoverHold) return;
  handoverHold = false;
  handoverStarted = performance.now() - handoverHeldElapsed;
  const remain = (handoverReduced ? HANDOVER_REDUCED_MS : HANDOVER_LIVE_MS) - handoverHeldElapsed;
  if (handoverTimer) window.clearTimeout(handoverTimer);
  handoverTimer = window.setTimeout(() => {
    handoverTimer = 0;
    if (handoverRunning()) arriveDrive(false);
  }, Math.max(0, remain));
}

function currentHandoverPhase(): HandoverPhase {
  if (!handoverStarted || handoverDone) return handoverDone ? 'ready' : 'idle';
  return handoverPhase(handoverElapsed(), handoverReduced);
}

function startHandover(): void {
  if (handoverDone) return;
  stopStepMove();
  handoverReduced = prefersReducedMotion();
  handoverSkipped = false;
  handoverStarted = performance.now();
  handoverBegan = handoverStarted;
  handoverLiveAt = 0;
  handoverSkipAt = 0;
  inspected = null;
  if (!driveWarmed) {
    viewport.warmupDrive();
    driveWarmed = true;
  }
  pose = spawnPose();
  kart = freshKart();
  steerAngle = 0;
  lastTick = 0;
  viewport.beginHandover(pose.x, pose.z);
  document.body.dataset.handover = handoverReduced ? 'reduced' : 'settle';
  if (!handoverHandle) handoverHandle = requestAnimationFrame(handoverLoop);
  if (handoverTimer) window.clearTimeout(handoverTimer);
  handoverTimer = window.setTimeout(() => {
    handoverTimer = 0;
    if (handoverRunning()) arriveDrive(false);
  }, handoverReduced ? HANDOVER_REDUCED_MS : HANDOVER_LIVE_MS);
}

function stopHandover(markDone: boolean): void {
  if (handoverHandle) cancelAnimationFrame(handoverHandle);
  handoverHandle = 0;
  if (handoverTimer) window.clearTimeout(handoverTimer);
  handoverTimer = 0;
  handoverStarted = 0;
  handoverHold = false;
  if (markDone) handoverDone = true;
  document.body.dataset.handover = markDone ? 'ready' : 'idle';
}

function skipHandover(fromGas: boolean): void {
  if (!handoverRunning()) return;
  handoverSkipped = true;
  handoverSkipAt = performance.now();
  arriveDrive(fromGas);
}

function arriveDrive(fromGas: boolean): void {
  const skipStarted = handoverSkipAt || performance.now();
  handoverLiveAt = performance.now();
  stopHandover(true);
  viewport.finishHandoverScene();
  mode = 'drive';
  driving = true;
  steerDirect = false;
  inspected = null;
  crashed = false;
  completed = false;
  pedalBrake = false;
  throttle = fromGas ? 1 : 0;
  viewport.restoreCarParts();
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.arriveOnRoad(handoverSkipped);
  showTakeover();
  driveHintHideAt = 0;
  lastTick = performance.now();
  controlsEntering = true;
  lean = 0;
  leanSpeed = pose.speed;
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
  if (handoverSkipped) handoverSkipAt = skipStarted;
}

/** Moves the car with the same physics the driver gets, so nothing changes when they take over. */
function rollDriveOff(): void {
  const now = performance.now();
  let remaining = lastTick ? Math.min(0.25, (now - lastTick) / 1000) : 0;
  lastTick = now;
  while (remaining > 0) {
    const dt = Math.min(0.02, remaining);
    remaining -= dt;
    const input = { throttle: driveOffThrottle(pose.speed), steerDeg: 0, maxSteer: state.p.maxSteer };
    const stepped = stepKart(pose, kart, dt, input, tuneGeom());
    pose = stepped.pose;
    kart = stepped.kart;
  }
}

/** Says out loud that the car is now theirs. Pressing gas or steering clears it. */
function showTakeover(): void {
  const el = document.querySelector<HTMLElement>('#takeover');
  if (!el) return;
  el.hidden = false;
  window.clearTimeout(takeoverTimer);
  takeoverTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 1900);
}

function handoverLoop(): void {
  if (!handoverStarted || handoverDone) {
    handoverHandle = 0;
    return;
  }
  const elapsed = handoverElapsed();
  const phase = handoverPhase(elapsed, handoverReduced);
  document.body.dataset.handover = phase;
  if (handoverHold) {
    paint();
    handoverHandle = requestAnimationFrame(handoverLoop);
    return;
  }
  viewport.setLean(handoverReduced ? 0 : launchLean(elapsed));
  if (handoverReduced) {
    viewport.frameHandoverReduced(Math.min(1, elapsed / HANDOVER_REDUCED_MS), pose.x, pose.z, pose.yaw);
  } else {
    if (phase === 'go') rollDriveOff();
    viewport.frameDriveOff(
      elapsed / HANDOVER_LIVE_MS,
      (elapsed - HANDOVER_LIVE_MS + HANDOVER_GO_MS) / HANDOVER_GO_MS,
      pose.x,
      pose.z,
      pose.yaw,
    );
  }
  paint();
  if (phase === 'ready' || elapsed >= (handoverReduced ? HANDOVER_REDUCED_MS : HANDOVER_LIVE_MS)) {
    arriveDrive(false);
    return;
  }
  handoverHandle = requestAnimationFrame(handoverLoop);
}

function enterDrive(): void {
  if (!unlocked && !allInstalled(state.a)) return;
  if (handoverRunning()) {
    skipHandover(false);
    return;
  }
  stopHandover(true);
  viewport.finishHandoverScene();
  mode = 'drive';
  driving = true;
  steerDirect = false;
  inspected = null;
  crashed = false;
  completed = false;
  pose = spawnPose();
  kart = freshKart();
  pedalBrake = false;
  stopStepMove();
  viewport.restoreCarParts();
  endFall();
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.setMode('drive');
  driveHintHideAt = 0;
  lastTick = performance.now();
  if (!driveHandle) driveHandle = requestAnimationFrame(driveLoop);
  paint();
}

function enterBuild(): void {
  if (handoverRunning()) stopHandover(true);
  endFall();
  const takeover = document.querySelector<HTMLElement>('#takeover');
  if (takeover) takeover.hidden = true;
  mode = 'build';
  driving = false;
  inspected = null;
  throttle = 0;
  steerAxis = 0;
  steerDirect = false;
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
  viewport.setMode('build');
  viewport.showBuildCues();
  paint();
  if (allInstalled(state.a)) viewport.frameFinishedCar();
}

function resetDriveLine(): void {
  endFall();
  pose = spawnPose();
  kart = freshKart();
  steerAngle = 0;
  steerAxis = 0;
  steerDirect = false;
  throttle = 0;
  pedalBrake = false;
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  pushKartFeel();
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

let lean = 0;
let leanSpeed = 0;

/** The nose lifts under gas and dips under braking. */
function leanWithSpeed(dt: number): void {
  const push = (pose.speed - leanSpeed) / dt;
  leanSpeed = pose.speed;
  const target = Math.max(-0.045, Math.min(0.035, push / 7000));
  lean += (target - lean) * (1 - Math.exp(-9 * dt));
  viewport.setLean(lean);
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
    const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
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
      if (fall) {
        stepOverEdge(dt);
        continue;
      }
      const drivePush = brakeDown ? Math.min(-0.35, throttle < 0 ? throttle : -1) : Math.max(0, throttle) || (keyGas ? 1 : 0);
      const stepped = stepKart(pose, kart, dt, { throttle: drivePush, steerDeg: steerAngle, maxSteer: state.p.maxSteer }, tuneGeom());
      pose = stepped.pose;
      kart = stepped.kart;
      viewport.setWheelPlants(pose.plants);
      viewport.setBrake(brakeDown ? Math.min(1, Math.abs(drivePush)) : 0);
      if (kart.overEdge) goOverEdge();
    }
    if (!driveHintHideAt && Math.abs(pose.speed) > 0.8) {
      driveHintHideAt = performance.now() + 3200;
    }
    pushKartFeel();
    viewport.sendTaterOff();
    if (!fall) leanWithSpeed(Math.min(0.1, Math.max(0.001, rawDt || 0.016)));
    paint();
  } finally {
    if (driving) driveHandle = requestAnimationFrame(driveLoop);
  }
}

function startStepMove(name: StepMove): void {
  buildAnim = { name, started: performance.now() };
  paint();
  if (!buildAnimHandle) buildAnimHandle = requestAnimationFrame(buildAnimLoop);
}

function stopStepMove(): void {
  buildAnim = null;
  if (buildAnimHandle) cancelAnimationFrame(buildAnimHandle);
  buildAnimHandle = 0;
}

function animProgress(): number {
  if (!buildAnim) return 0;
  return Math.min(1, (performance.now() - buildAnim.started) / ANIM_MS);
}

function animMotion(): { steerInput: number; rollDistance: number } {
  if (handoverRunning()) {
    viewport.setSpringPulse(handoverReduced ? 0 : landingBounce(handoverElapsed()));
    viewport.setBrake(0);
    return { steerInput: 0, rollDistance: pose.travel };
  }
  if (!buildAnim || mode !== 'build') {
    viewport.setSpringPulse(0);
    if (mode !== 'drive') viewport.setBrake(0);
    return { steerInput: mode === 'drive' ? state.s.steerInput : 0, rollDistance: pose.travel || state.s.rollScrub };
  }
  const progress = animProgress();
  const wave = Math.sin(progress * Math.PI * 2);
  if (buildAnim.name === 'suspension') {
    viewport.setSpringPulse(0.35 + 0.65 * Math.abs(wave));
    return { steerInput: 0, rollDistance: 0 };
  }
  viewport.setSpringPulse(0);
  if (buildAnim.name === 'steering') {
    viewport.setBrake(0);
    return { steerInput: wave * state.p.maxSteer * 0.85, rollDistance: 0 };
  }
  viewport.setBrake(Math.sin(progress * Math.PI));
  return { steerInput: 0, rollDistance: 0 };
}

function buildAnimLoop(): void {
  if (!buildAnim || mode !== 'build') {
    buildAnimHandle = 0;
    return;
  }
  paint();
  if (animProgress() >= 1) {
    buildAnim = null;
    buildAnimHandle = 0;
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

function inspectPart(id: InstanceId): void {
  const result = clickInstalledPart(state.a, id);
  // A second tap on the same part puts its note away.
  inspected = result.inspected === inspected ? null : result.inspected;
  paint();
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
  const phase = currentHandoverPhase();
  const onRoad = mode === 'drive' || handoverRunning();
  viewport.apply(car01, params, motion, state.step, {
    installed: mode === 'build' && !handoverRunning() ? state.a : ALL_INSTANCE_IDS,
    low: Boolean(currentStep(state.a)?.low),
    through: Boolean(currentStep(state.a)?.through),
    missing: handoverRunning() ? [] : currentStep(state.a)?.parts ?? [],
    justPlaced,
    hovered: handoverRunning() ? null : hovered,
    inspected: handoverRunning() ? null : inspected,
    mode,
  });
  if (onRoad) viewport.setWheelPlants(pose.plants);
  else viewport.setWheelPlants({ fl: 0, fr: 0, rl: 0, rr: 0 });
  viewport.setCarPose(pose.x, pose.z, pose.yaw, onRoad ? pose.roll : 0, onRoad ? pose.y : 0);
  viewport.resize();
  if (!driveWarmed && mode === 'build') {
    viewport.warmupDrive();
    driveWarmed = true;
  }
  const inspectedCopy = inspected
    ? { name: partLabel(inspected), note: partReadout(inspected).split(' — ')[1] ?? partReadout(inspected) }
    : null;
  syncChrome(chromeHost, state, mode, inspectedCopy, { steer: steerAngle, speed: pose.speed }, allInstalled(state.a), {
    cameraMoved: !reframePending && viewport.cameraMovedFromDefault(),
    unlocked: unlocked || allInstalled(state.a),
    hopping: pointed || misses >= 2 || state.a.length === 0,
    keyHint: mode === 'drive' && (driveHintHideAt === 0 || performance.now() < driveHintHideAt),
    handover: handoverRunning() ? phase : handoverDone && mode === 'build' ? 'ready' : 'idle',
    hideTray: allInstalled(state.a) && !handoverRunning(),
    lap: { lap: kart.lap, time: kart.lapTime, best: kart.best },
    boost: kart.boost > 0,
    crashed,
    completed,
    bowled: 0,
    bestJump: 0,
  });
  document.body.dataset.mode = mode;
  document.body.dataset.installed = String(state.a.length);
  const hud = document.querySelector<HTMLElement>('#drive-hud');
  if (hud) hud.classList.toggle('is-entering', mode === 'drive' && controlsEntering);
  if (controlsEntering && handoverLiveAt && performance.now() - handoverLiveAt > 520) controlsEntering = false;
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
    pickCard,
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
    getNote: () => '',
    getMode: () => mode,
    isDriving: () => driving,
    holdHandover,
    getHandover: () => ({
      phase: currentHandoverPhase(),
      elapsed: handoverElapsed(),
      done: handoverDone,
      skipped: handoverSkipped,
      reduced: handoverReduced,
      liveAt: handoverLiveAt,
      started: handoverStarted,
      skipMs: handoverSkipAt && handoverLiveAt ? handoverLiveAt - handoverSkipAt : 0,
      liveMs: handoverBegan && handoverLiveAt ? handoverLiveAt - handoverBegan : 0,
      frames: viewport.handoverFrameTimes(),
      scale: viewport.carScale(),
      size: viewport.carWorldSize(),
    }),
    partScreenPoint: (id: string) => viewport.partScreenPoint(id),
    partWorldPoint: (id: string) => viewport.partWorldPoint(id),
    wheelWorldVertices: (id: string) => viewport.wheelWorldVertices(id),
    getPose: () => pose,
    getFall: () => fall,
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
    explainPart: (id: string) => (isInstanceId(id) ? partReadout(id) : ''),
    getReadout: () => (inspected ? partReadout(inspected) : ''),
    inspectPart: (id: string) => {
      if (isInstanceId(id)) inspectPart(id);
    },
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
    setInspectCamera: (pos: [number, number, number], look: [number, number, number], hideFloor = false) => {
      viewport.setInspectCamera(pos, look, hideFloor);
    },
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
    if (handoverRunning()) {
      skipHandover(false);
      return;
    }
    if (mode !== 'build') return;
    reframePending = false;
    viewport.cancelCameraEase();
    const hit = viewport.pick(event.clientX, event.clientY);
    pointerDown = { x: event.clientX, y: event.clientY, id: hit.instanceId, at: performance.now() };
  },
  { capture: true },
);
canvasHost.addEventListener('pointermove', (event) => {
  const hit = viewport.pick(event.clientX, event.clientY);
  hovered = hit.instanceId;
  paint();
});
canvasHost.addEventListener('pointerup', (event) => {
  const dx = pointerDown ? event.clientX - pointerDown.x : 0;
  const dy = pointerDown ? event.clientY - pointerDown.y : 0;
  const elapsed = pointerDown ? performance.now() - pointerDown.at : 999;
  pointerDown = null;
  viewport.setOrbitEnabled(true);
  if (mode !== 'build') return;
  const hit = viewport.pick(event.clientX, event.clientY);
  const moved = Math.hypot(dx, dy);
  const tap = moved < 10 && elapsed < 300;
  if (!tap) {
    paint();
    return;
  }
  if (hit.instanceId && isInstanceId(hit.instanceId) && state.a.includes(hit.instanceId)) {
    inspectPart(hit.instanceId);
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
  inspected = null;
  paint();
});

const DRIVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

/**
 * A tab that was clicked keeps the focus, and the first key press after that makes the browser draw its focus ring.
 * The ring is for people who move with the Tab key, so clicking and driving let go of the tab.
 */
function releaseTabFocus(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.closest('.mode-tabs')) focused.blur();
}
window.addEventListener('click', (event) => {
  if (event.detail > 0) releaseTabFocus();
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key);
  if (mode === 'drive' && DRIVE_KEYS.has(key)) releaseTabFocus();
  if (handoverRunning()) {
    const gas = key === 'w' || key === 'arrowup';
    skipHandover(gas);
    if (gas) throttle = 1;
  }
  if (mode === 'drive' && (key === ' ' || key.startsWith('arrow') || key === 'r')) {
    event.preventDefault();
    if (key === 'r') reassembleRetry();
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

window.addEventListener(
  'pointerdown',
  (event) => {
    if (!handoverRunning()) return;
    const target = event.target;
    if (target instanceof Element && target.closest('#reset-bench, #mode-build, #reframe-cam, .brand-link')) return;
    skipHandover(false);
  },
  { capture: true },
);

paint();
setCardPictures(viewport.drawPartPictures(Object.entries(CARDS).map(([id, card]) => ({ id, looks: card.looks }))));
paint();
if (!prefersReducedMotion()) window.setTimeout(() => void viewport.loadCrew(), 1200);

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
      holdHandover: (on: boolean) => void;
      getHandover: () => {
        phase: string;
        elapsed: number;
        done: boolean;
        skipped: boolean;
        reduced: boolean;
        liveMs: number;
        skipMs: number;
        frames: number[];
        scale: { x: number; y: number; z: number };
        size: { x: number; y: number; z: number };
      };
    };
    __BUILDBENCH_DEBUG__?: {
      getCaption: () => string;
      getStep: () => string | null;
      getAnimation: () => { name: string | null; progress: number; active: boolean };
    };
  }
}
