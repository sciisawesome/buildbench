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
import { clampSteerAngle } from './engine/steer';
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
import { bumpPose, comesBack, easySteer, EGG_GOAL, eggsHit, giantSpot, hitsGiant, PUNCHLINE_AT, REST, ROAD_EGGS, RUN_GRIP, runTopSpeed, unfinished } from './engine/run';
import { restSound, sound, wakeSound, wakeSoundIfUsed } from './ui/sound';
import { bindThumbSteer } from './ui/thumb-steer';
import { BUILD_STEPS } from './engine/build-steps';
import { hasBuilt, loadBest, saveBest, saveBuilt } from './state/best';
import { projectRoad, roadPoint, roadSamples, roadSpawn, TREAD_LIFT, type RoadPose } from './engine/road';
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
/** How fast the steering follows the hand. */
const STEER_QUICKNESS = 24;
/** Steering set by a test script. */
let steerAxis = 0;
/** The steering as it is now. It follows the driver's hand a moment later. */
let steerNow = 0;
/** The side the driver last steered to, until the car is in line with the road again. */
let began = 0;
/** Test scripts can drive the car themselves, without the help people get. */
let handDriven = false;
/** Eggs knocked off the road on this run. */
/** Eggs that are not standing right now. They come back on the next lap. */
let eggs = new Set<number>();
let collected = 0;
/** Seconds it has taken so far. Stops at the last egg. */
let clock = 0;
let best = loadBest();
let newBest = false;
/** Whether the car was built on this device before, so building it again is a choice. */
let builtBefore = hasBuilt();
/** Where the giant egg stands, once there are enough small ones. */
let giantS: number | null = null;
/** Seconds since the car ran into the giant egg, and where it was. */
let bump: { from: RoadPose; seconds: number } | null = null;
/** The car is coming back together for a new race, not after a fall. */
let raceOver = false;
/** Someone has steered, so nobody needs telling how. */
let hasSteered = false;
let steerAngle = 0;
let pointerDown: { x: number; y: number; id: string | null; at: number } | null = null;
let lastEmptyTap = 0;
let reframePending = false;
let unlocked = allInstalled(state.a);
let crashed = false;
let completed = false;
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
  kart = freshKart();
  viewport.setWheelPlants(pose.plants);
}

/** A new race: no eggs yet, the clock at zero, and the giant one gone. */
function resetEggs(): void {
  eggs = new Set();
  collected = 0;
  clock = 0;
  newBest = false;
  giantS = null;
  bump = null;
  viewport.resetEggs();
}

/** After a fall the car needs all fifty again, but the clock runs on. Past the last egg the time is already set. */
function carryOn(): void {
  if (giantS !== null) {
    dropGiant();
    return;
  }
  eggs = new Set();
  collected = 0;
  viewport.resetEggs();
}

function dropGiant(): void {
  giantS = giantSpot(kart.s);
  viewport.bringGiant(giantS);
  sound.giant();
}

function finishRace(): void {
  newBest = best === null || clock < best;
  if (newBest) {
    best = clock;
    saveBest(clock);
  }
  dropGiant();
}

/** The car ran into the giant egg. It bounces back and watches what comes out. */
function stepBump(dt: number): void {
  if (!bump) return;
  const before = bump.seconds;
  bump = { ...bump, seconds: before + dt };
  pose = bumpPose(bump.from, bump.seconds);
  viewport.setWheelPlants(pose.plants);
  viewport.setSpringPulse(calmMotion ? 0 : Math.sin(bump.seconds * 18) * Math.exp(-4 * bump.seconds) * 1.4);
  viewport.setLean(calmMotion ? 0 : -0.09 * Math.sin(bump.seconds * 13) * Math.exp(-5 * bump.seconds));
  viewport.smashGiant(bump.seconds);
  if (before < PUNCHLINE_AT && bump.seconds >= PUNCHLINE_AT) sound.punchline();
}

/** The car comes back together at the start line, the same way it does after a trip off the edge. */
function driveAgain(): void {
  if (mode !== 'drive' || !bump) return;
  if (calmMotion) {
    restartRun();
    resetEggs();
    viewport.setMode('drive');
    paint();
    return;
  }
  const start = spawnPose();
  raceOver = true;
  fall = { ...startFall(pose), phase: 'rebuilding', time: 0, x: start.x, y: start.y, z: start.z, yaw: start.yaw, roll: 0 };
  bump = null;
  viewport.endBump();
  viewport.setFall(fall);
  restartRun();
}

function goOverEdge(): void {
  if (calmMotion) {
    restartRun();
    carryOn();
    endFall();
    viewport.setMode('drive');
    return;
  }
  sound.fall();
  fall = startFall(pose);
  viewport.setFall(fall);
}

function stepOverEdge(dt: number): void {
  if (!fall) return;
  const before = fall.phase;
  fall = stepFall(fall, dt, spawnPose());
  if (fall.phase === 'rebuilding' && before !== 'rebuilding') restartRun();
  if (fall.phase === 'done') {
    endFall();
    if (raceOver) resetEggs();
    else carryOn();
    raceOver = false;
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
    if (handoverRunning()) skipHandover();
    else enterDrive();
  },
  onBuild: () => enterBuild(),
  onPickCard: (id) => pickCard(id),
  onSwipeCards: () => {
    pointed = true;
    paint();
  },
  onReframe: () => {
    reframePending = true;
    if (mode === 'build' && allInstalled(state.a)) viewport.frameFinishedCar();
    else viewport.reframe();
    paint();
  },
  onRunAgain: () => driveAgain(),
  onInstantBuild: () => {
    if (!handoverRunning()) instantBuild();
  },
});
const thumb = bindThumbSteer(
  () => mode === 'drive' && !bump,
  (x, y) => {
    // On the drawn wheel its own middle counts, and anywhere else the middle of the screen.
    // The wheel sways at the start to show what it does, so this is the place it sways around.
    const wheel = document.querySelector('#wheel-place')?.getBoundingClientRect();
    if (wheel && wheel.width > 0) {
      const middle = wheel.left + wheel.width / 2;
      if (Math.hypot(x - middle, y - wheel.top - wheel.height / 2) < wheel.width * 0.75) return middle;
    }
    return window.innerWidth / 2;
  },
);
viewport.setFreeSpace(() => {
  const headline = chromeHost.querySelector('.brand-title')?.getBoundingClientRect();
  const header = chromeHost.querySelector('.top-bar')?.getBoundingClientRect();
  // The headline collapses to a dot in a low window, where the header is the lower edge.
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
  sound.land(BUILD_STEPS.indexOf(step), 0.17);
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
  sound.wrong();
  viewport.tryWrong(looks, big ? spots.slice(0, 1) : spots);
  paint();
}

/** For screen readers. Everyone else sees it happen. */
function say(text: string): void {
  const el = document.querySelector<HTMLElement>('#build-says');
  if (el) el.textContent = text;
}

/** Seats every part at once, for someone who has built the car before and wants to drive. */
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
    if (handoverRunning()) arriveDrive();
  }, Math.max(0, remain));
}

function currentHandoverPhase(): HandoverPhase {
  if (!handoverStarted || handoverDone) return handoverDone ? 'ready' : 'idle';
  return handoverPhase(handoverElapsed(), handoverReduced);
}

function startHandover(): void {
  if (handoverDone) return;
  builtBefore = true;
  saveBuilt();
  stopStepMove();
  handoverReduced = prefersReducedMotion();
  sound.driveOff();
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
    if (handoverRunning()) arriveDrive();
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

function skipHandover(): void {
  if (!handoverRunning()) return;
  handoverSkipped = true;
  handoverSkipAt = performance.now();
  arriveDrive();
}

function arriveDrive(): void {
  const skipStarted = handoverSkipAt || performance.now();
  handoverLiveAt = performance.now();
  stopHandover(true);
  viewport.finishHandoverScene();
  mode = 'drive';
  driving = true;
  inspected = null;
  crashed = false;
  completed = false;
  throttle = 0;
  viewport.restoreCarParts();
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.arriveOnRoad(handoverSkipped);
  resetEggs();
  showTakeover();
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

/** Says what to do, once the car is theirs, and until they have done it. */
function showTakeover(): void {
  const el = document.querySelector<HTMLElement>('#takeover');
  if (!el) return;
  el.hidden = false;
  window.clearTimeout(takeoverTimer);
  const hideOnceSteered = () => {
    if (hasSteered || mode !== 'drive' || bump) el.hidden = true;
    else takeoverTimer = window.setTimeout(hideOnceSteered, 300);
  };
  takeoverTimer = window.setTimeout(hideOnceSteered, 3400);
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
    arriveDrive();
    return;
  }
  handoverHandle = requestAnimationFrame(handoverLoop);
}

function enterDrive(): void {
  if (!unlocked && !allInstalled(state.a)) return;
  if (handoverRunning()) {
    skipHandover();
    return;
  }
  stopHandover(true);
  viewport.finishHandoverScene();
  mode = 'drive';
  driving = true;
  inspected = null;
  crashed = false;
  completed = false;
  handDriven = false;
  throttle = 0;
  steerAxis = 0;
  pose = spawnPose();
  kart = freshKart();
  stopStepMove();
  viewport.restoreCarParts();
  endFall();
  viewport.setWheelPlants(pose.plants);
  viewport.setBrake(0);
  viewport.setSpringPulse(0);
  pushKartFeel();
  viewport.setMode('drive');
  resetEggs();
  showTakeover();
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
  resetEggs();
  sound.drive(0);
  inspected = null;
  throttle = 0;
  steerAxis = 0;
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
  resetEggs();
  viewport.setMode('drive');
  pose = spawnPose();
  kart = freshKart();
  steerAngle = 0;
  steerAxis = 0;
  throttle = 0;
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
    const keyBrake = keys.has('s') || keys.has('arrowdown');
    const keySteer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (keys.has('a') || keys.has('arrowleft') ? -1 : 0);
    if (keySteer || thumb.held()) handDriven = false;
    const steer = keySteer || (handDriven ? steerAxis : thumb.axis());
    while (remaining > 0) {
      const dt = Math.min(0.05, remaining);
      remaining -= dt;
      viewport.stepEggs(dt);
      if (viewport.stepLooseRoad(dt, fall?.phase === 'rebuilding' ? 0 : kart.s, fall ? 0 : pose.speed)) sound.crumble();
      if (!bump && !raceOver && giantS === null) clock += dt;
      if (bump) {
        stepBump(dt);
        continue;
      }
      if (steer) hasSteered = true;
      steerNow += (steer - steerNow) * (1 - Math.exp(-STEER_QUICKNESS * dt));
      const hand = Math.abs(steer) < REST ? 0 : steerNow;
      began = fall ? 0 : Math.abs(hand) >= REST ? Math.sign(hand) : unfinished(pose, began);
      steerAngle = clampSteerAngle(handDriven || fall ? steerNow * state.p.maxSteer : easySteer(pose, hand, tuneGeom(), began), state.p.maxSteer);
      state = clampState({ ...state, s: { ...state.s, steerInput: steerAngle } });
      if (fall) {
        stepOverEdge(dt);
        continue;
      }
      // The car drives itself. Steering is all there is to learn, and the brake is there for keyboards.
      const push = keyBrake ? -1 : handDriven ? throttle : 1;
      const stepped = stepKart(pose, kart, dt, { throttle: push, steerDeg: steerAngle, maxSteer: state.p.maxSteer, grip: handDriven ? 1 : RUN_GRIP, topSpeed: handDriven ? undefined : runTopSpeed(collected) }, tuneGeom());
      pose = keyBrake && stepped.pose.speed < 0 ? { ...stepped.pose, speed: 0 } : stepped.pose;
      kart = stepped.kart;
      viewport.setWheelPlants(pose.plants);
      viewport.setBrake(push < 0 ? 1 : 0);
      for (const index of eggsHit(pose, eggs)) {
        eggs.add(index);
        viewport.knockEgg(index, pose);
        if (giantS !== null) continue;
        collected += 1;
        sound.egg(collected);
        if (collected === EGG_GOAL) finishRace();
      }
      for (const index of eggs) {
        if (giantS !== null || !comesBack(kart.s, ROAD_EGGS[index]!.s)) continue;
        eggs.delete(index);
        viewport.standEgg(index);
      }
      if (giantS !== null && hitsGiant(pose, giantS)) {
        bump = { from: pose, seconds: 0 };
        sound.crash();
        viewport.beginBump();
      } else if (kart.overEdge) goOverEdge();
    }
    sound.drive(fall || bump ? 0 : pose.speed / runTopSpeed(EGG_GOAL));
    pushKartFeel();
    viewport.sendTaterOff();
    if (!fall && !bump) leanWithSpeed(Math.min(0.1, Math.max(0.001, rawDt || 0.016)));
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
    if (!bump) viewport.setSpringPulse(0);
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
  syncChrome(chromeHost, state, mode, inspectedCopy, {
    cameraMoved: !reframePending && viewport.cameraMovedFromDefault(),
    unlocked: unlocked || allInstalled(state.a),
    builtBefore,
    hopping: pointed || misses >= 2 || state.a.length === 0,
    handover: handoverRunning() ? phase : handoverDone && mode === 'build' ? 'ready' : 'idle',
    hideTray: allInstalled(state.a) && !handoverRunning(),
    eggs: raceOver ? 0 : collected,
    clock: raceOver ? 0 : clock,
    best,
    newBest,
    steer: steerNow,
    bumped: bump !== null,
    finale: bump !== null && bump.seconds >= PUNCHLINE_AT,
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
      handDriven = true;
      throttle = nextThrottle;
      steerAxis = nextSteer;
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
    /** Hands over eggs, so a script needn't hit them all. */
    giveEggs: (count: number) => {
      collected = Math.min(EGG_GOAL - 1, collected + count);
    },
    /** Puts the rolling car anywhere along the road, so a script needn't drive the whole way. */
    jump: (distance: number) => {
      const road = roadPoint(distance);
      pose = { ...pose, x: road.x, z: road.z, y: road.height + TREAD_LIFT, yaw: Math.atan2(road.tz, road.tx) };
      kart = { ...kart, s: road.s };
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
    getRun: () => ({ eggs: collected, of: EGG_GOAL, clock, best, giantS, bump: bump?.seconds ?? null }),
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
      skipHandover();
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
  // Looking for the part under a finger is slow, and there is nothing to pick on the road.
  if (mode !== 'build') return;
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
  wakeSound();
  if (handoverRunning()) skipHandover();
  if (bump && bump.seconds >= PUNCHLINE_AT && (key === ' ' || key === 'enter')) {
    event.preventDefault();
    driveAgain();
    return;
  }
  if (mode === 'drive' && (key === ' ' || key.startsWith('arrow') || key === 'r')) {
    event.preventDefault();
    if (key === 'r') reassembleRetry();
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

// Safari starts sound at the end of a touch, other browsers at the start of a click.
for (const kind of ['pointerup', 'touchend', 'click']) window.addEventListener(kind, wakeSound, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) restSound();
  else wakeSoundIfUsed();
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
    skipHandover();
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
