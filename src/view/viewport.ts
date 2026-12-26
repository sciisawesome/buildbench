import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { requirePart } from '../framework/parts-lookup';
import { ThreeSink, type MaterialRole } from '../framework/sink-three';
import type { AssemblyBuild, MotionState, ParamValues } from '../framework/types';
import { DEFAULT_CLEARANCE } from '../framework/types';
import { instanceParams } from '../engine/assembly';
import { seatSlideOffset } from '../engine/bench';
import { ALL_INSTANCE_IDS, isInstanceId } from '../engine/build-flow';
import { chassisCenterY, chassisLength, chassisWidth, halfTrack, rearX, frontX, wheelRadius } from '../engine/layout';
import { chaseCameraOffset, headingFromYaw, threeRotationYFromYaw } from '../engine/drive-heading';
import { figureEightPoint } from '../engine/course';
import { PALETTE } from './palette';
import { projectRoad, roadHalfWidth, roadLength, roadPoint, type WheelPlants } from '../engine/road';
import { CourseScene } from './course-scene';
import { StuntScene } from './stunt-scene';
import { RoadScene } from './road-scene';
import { DriveFx } from './drive-fx';
import type { StuntPotato } from '../engine/stunt';
import { partLoose, partSeated, type Fall } from '../engine/fall';
import { easeInOut, easeSoft } from '../engine/handover';
import { makeBadge } from './badge';
import { Tater } from './tater';
import { makeOddThing, Tryout } from './tryout';
import { EggScene } from './egg-scene';
import { SHELL_BURSTS_AT } from '../engine/run';
import { prefersReducedMotion } from '../engine/handover';
import type { OddThing } from '../engine/build-steps';
import { STUDIO, StudioLight, contactShadow, shadowFloor } from './studio';

export type ViewPreset = 'three-quarter' | 'top' | 'front';
export type LabMode = 'build' | 'drive';

export interface ViewportBuildView {
  installed: readonly string[];
  /** Parts of the current step. They show as gray shapes where they belong. */
  missing: readonly string[];
  /** Looks at the car from down low, for the parts that go under the frame. */
  low: boolean;
  /** Shows the gray shape through whatever is in front of it. */
  through: boolean;
  justPlaced: string | readonly string[] | null;
  hovered: string | null;
  inspected: string | null;
  mode: LabMode;
}

interface InstanceView {
  id: string;
  root: THREE.Object3D;
}

/** How solid the gray shape of a missing part looks. */
const MISSING_OPACITY = 0.45;
const MISSING_PALE = new THREE.Color(PALETTE.tableShade);
const MISSING_DARK = new THREE.Color(PALETTE.aluminum);
/** Parts that go on together land one after another. */
const SETTLE_MS = 420;
/** Share of that time a part is in the air. */
const AIR = 0.4;
/** Parts come from this many times farther than their own short slide. */
const DROP = 4.5;
const SETTLE_GAP_MS = 45;

/** Each wheel, then the parts that ride up and down with it. */
const CORNERS = [
  ['wheel-fl', 'hub-fl', 'rotor-fl', 'caliper-fl', 'susp-fl', 'knuckle-l', 'kingpin-l'],
  ['wheel-fr', 'hub-fr', 'rotor-fr', 'caliper-fr', 'susp-fr', 'knuckle-r', 'kingpin-r'],
  ['wheel-rl', 'hub-rl', 'rotor-rl', 'caliper-rl', 'susp-rl'],
  ['wheel-rr', 'hub-rr', 'rotor-rr', 'caliper-rr', 'susp-rr'],
] as const;

interface FlyingPart {
  place: THREE.Vector3;
  facing: THREE.Quaternion;
  velocity: THREE.Vector3;
  axis: THREE.Vector3;
  rate: number;
}

export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly host: HTMLElement;
  private readonly instances = new Map<string, InstanceView>();
  private readonly carRoot = new THREE.Group();
  private readonly seats = new THREE.Group();
  private readonly tracks = new THREE.Group();
  private readonly ripples = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly floor: THREE.Mesh;
  private readonly driveMarks: THREE.Group;
  private readonly course: CourseScene;
  private readonly stunt: StuntScene;
  private readonly road: RoadScene;
  private readonly fx = new DriveFx();
  private readonly driver: THREE.Group;
  private readonly light: StudioLight;
  private plants: WheelPlants = { fl: 0, fr: 0, rl: 0, rr: 0 };
  private brake = 0;
  private springPulse = 0;
  private lookAhead = 0;
  private fovKick = 0;
  private freeSpace: (() => { top: number; bottom: number }) | null = null;
  private onOwnView: ((own: boolean) => void) | null = null;
  private readonly tater = new Tater();
  private lastTaterTick = 0;
  private glideFrom = -1e6;
  private hillPitch = 0;
  private readonly tryout = new Tryout();
  private shaking = false;
  private readonly eggs = new EggScene();
  private giantS = 0;
  /** Seconds since the car ran into the giant egg, and where the view was. */
  private bump: { seconds: number; from: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  /** When the last part comes down on the car. */
  private landsAt = 0;
  private fall: Fall | null = null;
  private fallStep = 0;
  private flying = new Map<string, FlyingPart>();
  private fallCam = { from: new THREE.Vector3(), look: new THREE.Vector3(), fov: 42 };
  private leanPitch = 0;
  private rollLean = 0;
  private hopMm = 0;
  private hopExtend = 0;
  private landCompress = 0;
  private lastFxTick = 0;
  private yardSale = false;
  private yardSlow = false;
  private heroCapture = false;
  private contactShadows: THREE.Group | null = null;
  private crashCam = false;
  private crashShake = 0;
  private settle = new Map<string, number>();
  private hoverLift = new Map<string, number>();
  private explode = 0;
  private ghost = false;
  private mode: LabMode = 'build';
  private targetCam = new THREE.Vector3(168, 92, 188);
  private targetLook = new THREE.Vector3(0, 12, 0);
  private animatingCam = false;
  private camAnimStart = 0;
  private camFrom = new THREE.Vector3();
  private lookFrom = new THREE.Vector3();
  private follow = false;
  private chaseReady = false;
  private lastChaseTick = 0;
  private trackPoints = new Map<string, THREE.Vector3[]>();
  private trackLines = new Map<string, THREE.Mesh>();
  private manualPanPx = 0;
  private framedWidth = 0;
  private framedHeight = 0;
  private finishedFrame = false;
  private lowView = false;
  private inspectHold: { pos: THREE.Vector3; look: THREE.Vector3; hideFloor: boolean } | null = null;
  private emptyBench = true;
  private camAnimMs = 500;
  private defaultCam = new THREE.Vector3(168, 92, 188);
  private defaultLook = new THREE.Vector3(0, 12, 0);
  private lastApply: {
    build: AssemblyBuild;
    params: ParamValues;
    state: MotionState;
    view: ViewportBuildView;
  } | null = null;
  private onCameraIdle: (() => void) | null = null;
  private handoverActive = false;
  private roadRide = false;
  private driveWarmed = false;
  private handoverCamFrom = new THREE.Vector3();
  private handoverLookFrom = new THREE.Vector3();
  private handoverCamTo = new THREE.Vector3();
  private handoverLookTo = new THREE.Vector3();
  private handoverCamT = 1;
  private handoverCamLocked = false;
  private handoverEase: 'none' | 'linear' | 'arc' = 'none';
  private readonly handoverCarNow = new THREE.Vector3();
  private lastFrameAt = 0;
  private frameTimes: number[] = [];
  private captureFrames = false;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4800);
    this.camera.position.copy(this.targetCam);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.65;
    this.controls.target.copy(this.targetLook);
    this.controls.minDistance = 90;
    this.controls.maxDistance = 980;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.cursorStyle = 'grab';
    this.controls.addEventListener('start', () => this.cancelCameraEase());

    this.light = new StudioLight(this.renderer, this.scene);
    // The far road fades into the page.
    this.scene.fog = new THREE.Fog(PALETTE.page, 900, 2100);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200), shadowFloor());
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.driveMarks = makeDriveMarks();
    this.driveMarks.visible = false;
    this.scene.add(this.driveMarks);

    this.course = new CourseScene();
    this.scene.add(this.course.root);
    this.stunt = new StuntScene();
    this.road = new RoadScene();
    this.scene.add(this.road.root);
    this.scene.add(this.fx.root);
    this.driver = new THREE.Group();
    this.driver.name = 'empty-cockpit';
    this.driver.visible = false;
    this.carRoot.add(this.driver);
    this.scene.add(this.tater.root);

    this.carRoot.name = 'car-root';
    this.scene.add(this.carRoot);
    this.seats.name = 'seat-cues';
    this.scene.add(this.seats);
    this.tracks.name = 'tire-tracks';
    this.scene.add(this.tracks);
    this.ripples.name = 'snap-ripples';
    this.scene.add(this.ripples);
    this.scene.add(this.tryout.root);
    this.scene.add(this.eggs.root);

    this.resize();
    this.applyModeCamera(this.mode, false);
    window.addEventListener('resize', () => this.resize());
    // WebKit can run this script before the stylesheet that follows it is applied.
    // The bench is then only as tall as the empty canvas (150px) and no window resize follows.
    // Watch the host so the canvas fills it once that stylesheet gives the host its full size.
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.resize()).observe(host);
    }
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /** Draws the real parts for the tray, with the same light and finish as the bench. */
  drawPartPictures(pictures: ReadonlyArray<{ id: string; looks: readonly string[] }>): Map<string, HTMLCanvasElement> {
    const css = 128;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const size = this.renderer.getSize(new THREE.Vector2());
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
    const stage = new THREE.Scene();
    stage.environment = this.scene.environment;
    stage.environmentIntensity = STUDIO.roomIntensity;
    const key = new THREE.DirectionalLight(STUDIO.keyColor, STUDIO.keyIntensity);
    key.position.copy(STUDIO.keyFrom);
    stage.add(key);
    this.renderer.setSize(css, css, false);
    this.renderer.setClearColor(PALETTE.page, 0);
    const drawn = new Map<string, HTMLCanvasElement>();
    for (const { id, looks } of pictures) {
      const root = this.copyParts(looks);
      camera.position.set(198, 150, 220);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      // Measured as the camera sees it, so every picture fills its card.
      const seenFrom = new THREE.Group();
      seenFrom.applyMatrix4(camera.matrixWorldInverse);
      seenFrom.add(root);
      const seen = new THREE.Box3().setFromObject(seenFrom, true);
      stage.add(root);
      const middle = seen.getCenter(new THREE.Vector3());
      const half = (Math.max(seen.max.x - seen.min.x, seen.max.y - seen.min.y) / 2) * 1.06;
      Object.assign(camera, { left: middle.x - half, right: middle.x + half, top: middle.y + half, bottom: middle.y - half });
      camera.updateProjectionMatrix();
      this.renderer.render(stage, camera);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = css * ratio;
      canvas.getContext('2d')?.drawImage(this.renderer.domElement, 0, 0, canvas.width, canvas.height);
      drawn.set(id, canvas);
      stage.remove(root);
    }
    this.renderer.setClearColor(PALETTE.page, 1);
    this.renderer.setSize(size.x, size.y, true);
    return drawn;
  }

  /** Loose copies in their real colors, even while the parts themselves show as gray shapes. */
  private copyParts(looks: readonly string[]): THREE.Group {
    const group = new THREE.Group();
    for (const look of looks) {
      const part = this.instances.get(look)?.root;
      const copy = part ? part.clone() : makeOddThing(look as OddThing);
      if (part) {
        copy.position.set(0, 0, 0);
        copy.quaternion.identity();
      }
      copy.visible = true;
      copy.traverse((child) => {
        if (!part || !(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
        const own = child.material.clone();
        const clay = child.material.userData.clay;
        if (clay instanceof THREE.Color) own.color.copy(clay);
        child.material = own;
        child.castShadow = true;
      });
      const badge = copy.getObjectByName('studio-badge');
      if (badge) badge.visible = false; // too small for a card
      group.add(copy);
    }
    return group;
  }

  /** Tries the wrong part on the car, in the places where the right ones are missing. */
  tryWrong(looks: readonly string[], spots: readonly string[]): void {
    const places = spots.flatMap((id) => {
      const root = this.instances.get(id)?.root;
      return root ? [new THREE.Box3().setFromObject(root, true).getCenter(new THREE.Vector3())] : [];
    });
    const hand = new THREE.Vector3(0, -0.7, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const from = this.camera.position.clone().addScaledVector(hand, this.camera.position.length() * 0.55);
    this.tryout.start(() => this.copyParts(looks), places, from, performance.now(), prefersReducedMotion());
  }

  stopTrying(): void {
    this.tryout.stop();
  }

  setExplode(amount: number): void {
    this.explode = amount;
  }

  setGhost(on: boolean): void {
    this.ghost = on;
  }

  setManualPan(px: number): void {
    this.manualPanPx = px;
    this.applyModeCamera(this.mode, true);
  }

  setMode(mode: LabMode, animate = true): void {
    this.mode = mode;
    this.handoverActive = false;
    this.handoverEase = 'none';
    this.follow = mode === 'drive';
    this.chaseReady = false;
    this.controls.enabled = mode !== 'drive';
    this.driveMarks.visible = false;
    this.setCourseVisible(false);
    this.stunt.setVisible(false);
    this.road.setVisible(mode === 'drive');
    this.road.setReveal(1e6, 0, 0, false);
    this.floor.visible = mode !== 'drive';
    this.roadRide = mode === 'drive';
    this.seats.visible = mode !== 'drive';
    this.driver.visible = false;
    if (mode === 'drive') this.finishedFrame = false;
    else this.tater.hide();
    this.applyModeCamera(mode, animate);
  }

  setCourseVisible(on: boolean): void {
    this.course.setVisible(on);
  }

  courseVisible(): boolean {
    return this.course.visible && this.course.cones.visible;
  }

  stepCourse(dt: number, carX: number, carZ: number, yaw: number): void {
    const heading = headingFromYaw(yaw);
    this.course.bumpCones(carX, carZ, heading.x, heading.z);
    this.course.step(dt);
  }

  beginCrashStage(): void {
    this.course.setVisible(false);
    this.course.setCrashVisible(true);
    this.crashCam = true;
    this.follow = false;
    this.controls.enabled = false;
  }

  updateCrashStage(opts: {
    barrier: number;
    potatoDrop: number;
    carX: number;
    carZ: number;
    yaw: number;
    launchPotato: boolean;
    shake: number;
    dt: number;
  }): void {
    this.course.raiseBarrier(opts.barrier);
    if (opts.launchPotato) {
      const potato = this.course.potatoWorld();
      this.course.launchPotato(potato?.x ?? opts.carX + 18, potato?.y ?? 18, potato?.z ?? opts.carZ);
    } else if (opts.potatoDrop > 0 && !this.course.potatoHasLaunched()) {
      this.course.dropPotato(opts.carX, opts.carZ, opts.yaw, opts.potatoDrop);
    }
    this.course.step(opts.dt);
    this.crashShake = opts.shake;
    this.alignCrashCamera(opts.carX, opts.carZ);
  }

  endCrashStage(): void {
    this.crashCam = false;
    this.crashShake = 0;
    this.course.clearCrash();
    this.camera.up.set(0, 1, 0);
  }

  crashLeftovers(): number {
    return this.scatteredCount();
  }

  scatteredCount(): number {
    if (!this.yardSale) return this.stunt.leftoverCount();
    let n = this.stunt.leftoverCount();
    for (const item of this.instances.values()) {
      if (item.root.parent !== this.carRoot) n += 1;
    }
    return n;
  }

  setCarLift(y: number, pitch: number, roll: number): void {
    this.carRoot.userData.lift = y;
    this.carRoot.userData.roll = roll;
    this.carRoot.position.y = y;
    this.carRoot.rotation.x = pitch;
    this.carRoot.rotation.z = roll;
  }

  stepStuntScene(dt: number, potatoes: readonly StuntPotato[]): void {
    this.stunt.syncPotatoes(potatoes);
    this.stunt.step(dt, performance.now());
  }

  resetStuntScene(): void {
    this.stunt.clearDebris();
    this.stunt.resetPotatoes();
    this.restoreCarParts();
  }

  beginYardSale(opts: { firstPart?: string; slow?: boolean } = {}): void {
    if (this.yardSale && !opts.firstPart) return;
    this.yardSale = true;
    this.yardSlow = Boolean(opts.slow);
    this.driver.visible = false;
    if (this.contactShadows) this.contactShadows.visible = false;
    const origin = this.carRoot.getWorldPosition(new THREE.Vector3());
    const ids = [...this.instances.keys()];
    const first = opts.firstPart && this.instances.has(opts.firstPart) ? [opts.firstPart] : ids;
    for (const id of first) this.detachPart(id, origin, Boolean(opts.slow));
    if (!opts.firstPart) this.detachDriver(origin, Boolean(opts.slow));
    else {
      window.setTimeout(() => {
        if (!this.yardSale) return;
        for (const id of ids) {
          if (id !== opts.firstPart) this.detachPart(id, origin, true);
        }
        this.detachDriver(origin, true);
      }, 200);
    }
  }

  private detachPart(id: string, origin: THREE.Vector3, slow: boolean): void {
    const item = this.instances.get(id);
    if (!item || item.root.parent !== this.carRoot) return;
    const world = new THREE.Vector3();
    item.root.getWorldPosition(world);
    this.scene.attach(item.root);
    item.root.position.copy(world);
    item.root.visible = true;
    const dx = world.x - origin.x;
    const dz = world.z - origin.z;
    const dist = Math.hypot(dx, dz) || 1;
    const kick = slow ? 28 : 70;
    item.root.userData.vx = (dx / dist) * kick + 36 + Math.random() * 24;
    item.root.userData.vy = (slow ? 18 : 34) + Math.random() * 28;
    item.root.userData.vz = (dz / dist) * kick + (Math.random() - 0.5) * 40;
    item.root.userData.wx = (Math.random() - 0.5) * 8;
    item.root.userData.wy = (Math.random() - 0.5) * 8;
  }

  private detachDriver(_origin: THREE.Vector3, _slow: boolean): void {
    this.driver.visible = false;
  }

  stepYardSale(dt: number): void {
    if (!this.yardSale) return;
    const movers = [...this.instances.values()].map((item) => item.root).concat(this.stunt.debris.children);
    for (const root of movers) {
      root.userData.vy = Number(root.userData.vy ?? 0) - 180 * dt;
      root.position.x += Number(root.userData.vx ?? 0) * dt;
      root.position.y += Number(root.userData.vy ?? 0) * dt;
      root.position.z += Number(root.userData.vz ?? 0) * dt;
      root.rotation.x += Number(root.userData.wx ?? 0) * dt;
      root.rotation.y += Number(root.userData.wy ?? 0) * dt;
      if (root.position.y < 6) {
        root.position.y = 6;
        root.userData.vy = Math.abs(Number(root.userData.vy ?? 0)) * 0.28;
        root.userData.vx = Number(root.userData.vx ?? 0) * 0.86;
        root.userData.vz = Number(root.userData.vz ?? 0) * 0.86;
      }
    }
  }

  restoreCarParts(): void {
    this.yardSale = false;
    this.yardSlow = false;
    this.stunt.clearDebris();
    if (this.contactShadows) this.contactShadows.visible = true;
    for (const item of this.instances.values()) {
      this.carRoot.add(item.root);
      item.root.userData.vx = 0;
      item.root.userData.vy = 0;
      item.root.userData.vz = 0;
      item.root.userData.wx = 0;
      item.root.userData.wy = 0;
    }
    this.driver.visible = false;
  }

  yardSaleActive(): boolean {
    return this.yardSale;
  }

  leakedMeshes(): number {
    if (this.yardSale) return this.scatteredCount();
    let leaked = this.stunt.leftoverCount();
    for (const item of this.instances.values()) {
      if (item.root.parent !== this.carRoot) leaked += 1;
    }
    return leaked;
  }

  setInspectCamera(pos: [number, number, number], look: [number, number, number], hideFloor = false): void {
    this.inspectHold = {
      pos: new THREE.Vector3(pos[0], pos[1], pos[2]),
      look: new THREE.Vector3(look[0], look[1], look[2]),
      hideFloor,
    };
    this.controls.enabled = false;
    this.animatingCam = false;
    this.follow = false;
  }

  clearInspectCamera(): void {
    this.inspectHold = null;
    this.controls.enabled = true;
    this.floor.visible = this.mode !== 'drive';
  }

  setHeroCapture(on: boolean): void {
    this.heroCapture = on;
    this.follow = false;
    this.controls.enabled = !on;
    this.stunt.setVisible(false);
    this.driver.visible = false;
    if (on) {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(132, 70, 148);
      this.controls.target.set(16, 14, 0);
      this.camera.lookAt(16, 14, 0);
    }
  }

  private alignChaseCamera(x: number, z: number, yaw: number, snap = false): void {
    this.camera.up.set(0, 1, 0);
    const aspect = this.camera.aspect || 1;
    const portrait = aspect < 1 || (this.host.clientWidth || 800) < 760;
    const back = portrait ? 340 : 292;
    const height = portrait ? 168 : 132;
    const ahead = portrait ? 96 : 168;
    const lookY = portrait ? 20 : 18;
    const pull = 1 + Math.min(0.12, Math.max(0, this.fovKick) / 55);
    this.camera.fov = (portrait ? 58 : 42) + this.fovKick;
    this.camera.updateProjectionMatrix();
    const lookYaw = yaw + this.lookAhead;
    const offset = chaseCameraOffset(yaw, back * pull);
    const heading = headingFromYaw(lookYaw);
    const desiredCam = new THREE.Vector3(x + offset.x, height, z + offset.z);
    const desiredLook = new THREE.Vector3(x + heading.x * ahead, lookY, z + heading.z * ahead);
    const now = performance.now();
    const dt = this.lastChaseTick ? Math.min(0.05, (now - this.lastChaseTick) / 1000) : 0.016;
    this.lastChaseTick = now;
    if (snap || !this.chaseReady) {
      this.camera.position.copy(desiredCam);
      this.controls.target.copy(desiredLook);
      this.chaseReady = true;
    } else {
      const settled = Math.min(1, (now - this.glideFrom) / 900);
      const blend = 1 - Math.exp(-(5 + 17 * settled) * dt);
      this.camera.position.lerp(desiredCam, blend);
      this.controls.target.lerp(desiredLook, blend);
    }
    this.camera.lookAt(this.controls.target);
  }

  carScreenBox(): { left: number; right: number; top: number; bottom: number } {
    const box = new THREE.Box3().setFromObject(this.yardSale ? this.scene : this.carRoot);
    const corners = [
      [box.min.x, box.min.y, box.min.z],
      [box.min.x, box.min.y, box.max.z],
      [box.min.x, box.max.y, box.min.z],
      [box.min.x, box.max.y, box.max.z],
      [box.max.x, box.min.y, box.min.z],
      [box.max.x, box.min.y, box.max.z],
      [box.max.x, box.max.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
    ] as const;
    const rect = this.renderer.domElement.getBoundingClientRect();
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const corner of corners) {
      const projected = new THREE.Vector3(corner[0], corner[1], corner[2]).project(this.camera);
      const x = rect.left + ((projected.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - projected.y) / 2) * rect.height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, right, top, bottom };
  }

  intactCarScreenBox(): { left: number; right: number; top: number; bottom: number } {
    const box = new THREE.Box3().setFromObject(this.carRoot);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    ];
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const corner of corners) {
      const projected = corner.project(this.camera);
      const x = rect.left + ((projected.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - projected.y) / 2) * rect.height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, right, top, bottom };
  }

  stuntLandmarkScreen(): { fan: { x: number; y: number }; potatoes: { x: number; y: number }; ramp: { x: number; y: number } } {
    return {
      fan: this.worldToScreen(220, 28, -78),
      potatoes: this.worldToScreen(420, 12, 0),
      ramp: this.worldToScreen(686, 16, 0),
    };
  }

  private alignCrashCamera(x: number, z: number): void {
    const shake = this.crashShake;
    this.camera.up.set(0, 1, 0);
    const lookX = x + 78;
    const lookY = 14;
    const lookZ = z;
    this.controls.target.set(x + 70, 16, z);
    let camX = x - 36 + shake * 4;
    let camY = 118 + shake * 2;
    let camZ = z + 248;
    const aspect = this.camera.aspect || 1;
    if (aspect < 1) {
      const pull = Math.min(2.7, 1.18 / Math.max(aspect, 0.42));
      camX = lookX + (camX - lookX) * pull;
      camY = lookY + (camY - lookY) * pull;
      camZ = lookZ + (camZ - lookZ) * pull;
    }
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);
  }

  setPreset(preset: ViewPreset): void {
    if (preset === 'top') {
      this.targetCam.set(0, 210, 0.1);
      this.targetLook.set(0, 8, 0);
    } else if (preset === 'front') {
      this.targetCam.set(170, 42, 0);
      this.targetLook.set(10, 14, 0);
    } else if (this.mode === 'drive') {
      this.targetCam.set(0, 260, 48);
      this.targetLook.set(0, 8, 0);
    } else {
      this.targetCam.set(198, 148, 220);
      this.targetLook.set(0, -6, 0);
    }
    this.beginCameraAnim();
  }

  closeup(): void {
    this.follow = false;
    this.controls.enabled = true;
    this.targetCam.set(78, 42, 86);
    this.targetLook.set(8, 12, 0);
    this.beginCameraAnim();
  }

  rebuild(build: AssemblyBuild, params: ParamValues): void {
    for (const view of this.instances.values()) {
      view.root.parent?.remove(view.root);
      disposeObject(view.root);
    }
    this.instances.clear();

    for (const inst of build.parts) {
      const part = requirePart(inst.part);
      const sink = new ThreeSink();
      sink.setRole(roleFor(part.category, inst.id));
      const visual = part.draw(instanceParams(inst, params), { build: params, clearance: params.axleClearance ?? DEFAULT_CLEARANCE }, sink);
      const root = visual.root as THREE.Object3D;
      if (inst.mirror === 'z') root.scale.z *= -1;
      if (inst.id === 'body') root.add(makeBadge(params, `${import.meta.env.BASE_URL}logo.png`));
      root.name = inst.id;
      root.userData.instanceId = inst.id;
      root.traverse((child) => {
        child.userData.instanceId = inst.id;
      });
      this.scene.add(root);
      this.instances.set(inst.id, { id: inst.id, root });
    }
  }

  apply(
    build: AssemblyBuild,
    params: ParamValues,
    state: MotionState,
    _step: number,
    view: ViewportBuildView,
  ): void {
    const installed = new Set(view.installed);
    if (view.justPlaced) {
      const placed = typeof view.justPlaced === 'string' ? [view.justPlaced] : view.justPlaced;
      const nowPlaced = performance.now();
      this.landsAt = nowPlaced + SETTLE_MS * AIR;
      placed.forEach((id, i) => {
        this.settle.set(id, nowPlaced + i * SETTLE_GAP_MS);
        this.spawnRipple(id);
      });
    }
    const sameBench = this.lastApply?.view.mode === 'build' && this.mode === 'build';
    this.lastApply = { build, params, state, view: { ...view, justPlaced: null } };
    this.mode = view.mode;
    if (view.mode === 'build' && !this.handoverActive) {
      const empty = !installed.has('chassis');
      if (empty !== this.emptyBench || view.low !== this.lowView) {
        this.emptyBench = empty;
        this.lowView = view.low;
        if (!this.finishedFrame) this.applyModeCamera('build', sameBench && !empty);
      }
    }
    const now = performance.now();

    for (const inst of build.parts) {
      const item = this.instances.get(inst.id);
      if (!item) continue;
      const onCar = installed.has(inst.id);
      const missing = view.mode === 'build' && !onCar && view.missing.includes(inst.id);
      const settle = this.settle.get(inst.id);
      item.root.visible = missing || (onCar && (settle === undefined || now >= settle));
      if (!item.root.visible) continue;

      if (this.yardSale) {
        item.root.visible = onCar;
        continue;
      }
      if (onCar || missing) {
        if (item.root.parent !== this.carRoot) this.carRoot.add(item.root);
        const pose = state.transforms[inst.id];
        if (!pose) continue;
        const slide = settle === undefined ? [0, 0, 0] : seatSlideOffset(isInstanceId(inst.id) ? inst.id : 'chassis');
        const t = settle === undefined ? 1 : 1 - DROP * dropLeft((now - settle) / SETTLE_MS);
        const explode = this.explode;
        const hover = view.hovered === inst.id || view.inspected === inst.id ? this.hoverAmount(inst.id, now) : 0;
        item.root.position.set(
          pose.position[0] * (1 + explode * 0.55) + slide[0] * (1 - t),
          pose.position[1] + slide[1] * (1 - t) + explode * (inst.id === 'chassis' ? -8 : 10) + hover + this.plantFor(inst.id) - this.pulseDrop(inst.id),
          pose.position[2] * (1 + explode * 0.7) + slide[2] * (1 - t),
        );
        item.root.quaternion.set(pose.rotation[0], pose.rotation[1], pose.rotation[2], pose.rotation[3]);
        this.spinMechanisms(item.root, inst.id, state);
      }

      item.root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = !missing;
          if (child.name === 'studio-badge') {
            child.visible = !missing && Boolean(child.userData.ready);
            child.castShadow = false;
          }
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const ghosted = this.ghost && inst.id === 'chassis';
            mat.userData.clay ??= mat.color.clone();
            mat.color.copy(mat.userData.clay as THREE.Color);
            if (missing) mat.color.copy(MISSING_PALE);
            mat.polygonOffset = missing && view.through;
            mat.polygonOffsetUnits = -60000;
            mat.transparent = ghosted || missing;
            mat.opacity = ghosted ? 0.55 : missing ? MISSING_OPACITY : 1;
            mat.emissive.set(ghosted ? PALETTE.clayTeal : '#000000');
            mat.emissiveIntensity = ghosted ? 0.18 : 0;
            mat.depthWrite = !ghosted;
          }
        }
      });
    }

    this.syncSeats(params, view);
    this.driver.visible = false;
    this.syncContactShadows(params, view.installed);
  }

  private syncContactShadows(params: ParamValues, installed: readonly string[]): void {
    const wheels = [
      ['wheel-fl', frontX(params), -halfTrack(params)],
      ['wheel-fr', frontX(params), halfTrack(params)],
      ['wheel-rl', rearX(params), -halfTrack(params)],
      ['wheel-rr', rearX(params), halfTrack(params)],
    ] as const;
    const radius = wheelRadius(params);
    if (!this.contactShadows) {
      this.contactShadows = new THREE.Group();
      this.contactShadows.name = 'contact-shadows';
      for (const [id] of wheels) {
        const shadow = contactShadow(radius * 3, radius * 1.9);
        shadow.name = id;
        this.contactShadows.add(shadow);
      }
      this.carRoot.add(this.contactShadows);
    }
    for (const [id, x, z] of wheels) {
      const shadow = this.contactShadows.getObjectByName(id);
      if (!shadow) continue;
      shadow.visible = installed.includes(id) || this.mode !== 'build' || this.heroCapture;
      shadow.position.set(x, 0.3, z);
    }
  }

  setCarPose(x: number, z: number, yaw: number, lean = 0, rideY = 0): void {
    const rotationY = threeRotationYFromYaw(yaw);
    const y = this.mode === 'drive' || this.roadRide ? rideY : 0;
    this.carRoot.position.set(x, y, z);
    this.light.follow(x, z);
    this.carRoot.rotation.order = 'YXZ';
    this.carRoot.rotation.set(lean, rotationY, this.hillPitch + this.leanPitch);
    this.seats.position.set(x, 0, z);
    this.seats.rotation.set(0, rotationY, 0);
    const falling = this.fall?.phase === 'tipping' || this.fall?.phase === 'falling';
    if (this.fall && falling) this.tumble(this.fall);
    if ((this.mode === 'drive' || this.roadRide) && this.hopMm < 1 && !falling) this.snapWheelsToRoad();
    if (this.fall) this.scatterParts(this.fall);
    if (this.mode === 'drive' && !this.fall) this.syncDriveFx();
    if (this.fall) this.alignFallCamera(this.fall, x, z, yaw);
    else if (this.bump) this.alignBumpCamera(this.bump);
    else if (this.crashCam) this.alignCrashCamera(x, z);
    else if (this.follow) this.alignChaseCamera(x, z, yaw);
  }

  resetEggs(): void {
    this.bump = null;
    this.eggs.reset();
    this.road.loose.reset();
  }

  /** Lets go of the road ahead. Returns true when a new stretch starts to break. */
  stepLooseRoad(dt: number, carS: number, speed: number): boolean {
    return this.road.loose.step(dt, carS, speed, prefersReducedMotion());
  }

  bringGiant(s: number): void {
    this.giantS = s;
    this.eggs.bringGiant(s);
  }

  standEgg(index: number): void {
    this.eggs.standAgain(index);
  }

  stepEggs(dt: number): void {
    this.eggs.step(dt, this.mode === 'drive', prefersReducedMotion());
  }

  knockEgg(index: number, pose: { x: number; z: number; yaw: number; vx: number; vz: number }): void {
    const egg = this.eggs.place(index);
    const side = (egg.z - pose.z) * Math.cos(pose.yaw) - (egg.x - pose.x) * Math.sin(pose.yaw);
    this.eggs.knock(index, pose.vx, pose.vz, side);
  }

  beginBump(): void {
    this.bump = { seconds: 0, from: this.camera.position.clone(), look: this.controls.target.clone(), fov: this.camera.fov };
  }

  smashGiant(seconds: number): void {
    if (this.bump) this.bump.seconds = seconds;
    this.eggs.smash(seconds, prefersReducedMotion());
  }

  endBump(): void {
    this.bump = null;
  }

  /** Swings up and round to one side, so the car and what is in the egg both fit. */
  private alignBumpCamera(bump: { seconds: number; from: THREE.Vector3; look: THREE.Vector3; fov: number }): void {
    const road = roadPoint(this.giantS);
    const portrait = this.camera.aspect < 1;
    const [back, side, up, aim] = portrait ? [730, 170, 250, 152] : [1060, 320, 262, 124];
    const t = easeInOut(Math.min(1, bump.seconds / 1.3));
    const place = new THREE.Vector3(road.x - road.tx * back + road.nx * side, up, road.z - road.tz * back + road.nz * side);
    const look = new THREE.Vector3(road.x - road.tx * 70, aim, road.z - road.tz * 70);
    this.camera.position.lerpVectors(bump.from, place, t);
    this.controls.target.lerpVectors(bump.look, look, easeInOut(Math.min(1, bump.seconds / 0.7)));
    // A knock when the car hits, and a smaller one when the shell bursts.
    const knock = prefersReducedMotion() ? 0 : Math.exp(-7 * bump.seconds) * 9 + (bump.seconds > SHELL_BURSTS_AT ? Math.exp(-6 * (bump.seconds - SHELL_BURSTS_AT)) * 7 : 0);
    this.camera.position.y += Math.sin(bump.seconds * 62) * knock;
    this.camera.fov = THREE.MathUtils.lerp(bump.fov, portrait ? 58 : 42, t);
    this.camera.updateProjectionMatrix();
    this.lastChaseTick = performance.now();
    this.camera.lookAt(this.controls.target);
  }

  /** Follows a trip off the edge. Pass null once the car is whole and back on the road. */
  setFall(fall: Fall | null): void {
    if (fall && fall.phase !== 'falling' && fall.phase !== this.fall?.phase) {
      this.fallCam.from.copy(this.camera.position);
      this.fallCam.look.copy(this.controls.target);
      this.fallCam.fov = this.camera.fov;
    }
    if (this.contactShadows) this.contactShadows.visible = !fall;
    if (!fall || fall.phase === 'rebuilding') this.flying.clear();
    this.fallStep = fall && this.fall ? Math.max(0, fall.time - this.fall.time) : 0;
    this.fall = fall;
  }

  /** Turns the whole car about the edge of the road, on top of the way it was facing. */
  private tumble(fall: Fall): void {
    const tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(fall.out.z, 0, -fall.out.x), fall.tip);
    const twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fall.twist);
    this.carRoot.quaternion.premultiply(twist).premultiply(tip);
    this.carRoot.updateMatrixWorld(true);
  }

  /** On the way down the parts shake loose and fly on by themselves. At the start line they drop back in build order. */
  private scatterParts(fall: Fall): void {
    ALL_INSTANCE_IDS.forEach((id, index) => {
      const root = this.instances.get(id)?.root;
      if (!root?.visible) return;
      const order = index / (ALL_INSTANCE_IDS.length - 1);
      // Fixed for each part, so the pieces look thrown at random but never jump between frames.
      const spin = Math.sin(index * 12.9898);
      const drift = Math.sin(index * 78.233);
      if (fall.phase !== 'rebuilding') {
        if (partLoose(fall, order)) this.flyPart(id, root, fall, spin, drift);
        return;
      }
      const seated = partSeated(fall, order);
      root.visible = seated > 0;
      const left = (1 - seated) ** 3;
      root.position.y += left * 260;
      root.rotateY(drift * 2.4 * left);
    });
  }

  /** A loose part keeps the speed it had on the tumbling car, plus a small kick, and falls like everything else. */
  private flyPart(id: string, root: THREE.Object3D, fall: Fall, spin: number, drift: number): void {
    let part = this.flying.get(id);
    if (!part) {
      const place = root.getWorldPosition(new THREE.Vector3());
      const arm = place.clone().sub(new THREE.Vector3(fall.middle.x, fall.middle.y, fall.middle.z));
      const turn = new THREE.Vector3(fall.out.z, 0, -fall.out.x).multiplyScalar(fall.tipRate);
      const velocity = turn.clone().cross(arm).multiplyScalar(0.6).addScaledVector(arm, 1.1);
      velocity.x += fall.velocity.x + drift * 45;
      velocity.y += spin * 70;
      velocity.z += fall.velocity.z + spin * 45;
      part = {
        place,
        facing: root.getWorldQuaternion(new THREE.Quaternion()),
        velocity,
        axis: turn.normalize().add(new THREE.Vector3(drift, spin, -drift).multiplyScalar(0.8)).normalize(),
        rate: fall.tipRate + spin * 4,
      };
      this.flying.set(id, part);
    } else {
      // The fall itself is shared, so parts spread out from the car and never outrun it.
      part.place.addScaledVector(part.velocity, this.fallStep);
      part.place.y += fall.velocity.y * this.fallStep;
      part.facing.premultiply(new THREE.Quaternion().setFromAxisAngle(part.axis, part.rate * this.fallStep));
    }
    root.position.copy(this.carRoot.worldToLocal(part.place.clone()));
    root.quaternion.copy(this.carRoot.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(part.facing));
  }

  /** Leans out over the edge to watch the car go down, then flies back to the start line. Nothing cuts. */
  private alignFallCamera(fall: Fall, x: number, z: number, yaw: number): void {
    const { from, look, fov } = this.fallCam;
    if (fall.phase !== 'rebuilding') {
      const lean = easeInOut(Math.min(1, fall.time / 0.8));
      const portrait = this.camera.aspect < 1;
      const back = portrait ? 230 : 210;
      // A phone is narrow, so the view stays nearer the road to keep the edge in the picture.
      const side = portrait ? 25 : 95;
      const aside = portrait ? 42 : 0;
      const { rim, along, out, middle } = fall;
      const over = new THREE.Vector3(rim.x - along.x * back + out.x * side, rim.y + (portrait ? 250 : 200), rim.z - along.z * back + out.z * side);
      this.camera.position.lerpVectors(from, over, lean);
      const watch = new THREE.Vector3(middle.x - out.x * aside, Math.max(middle.y, rim.y - 900), middle.z - out.z * aside);
      this.controls.target.lerpVectors(look, watch, easeInOut(Math.min(1, fall.time / 0.5)));
    } else {
      this.alignChaseCamera(x, z, yaw, true);
      const t = easeInOut(Math.min(1, fall.time / 0.95));
      const arrive = this.camera.position.clone();
      const ahead = this.controls.target.clone().sub(arrive);
      const before = look.clone().sub(from);
      const reach = THREE.MathUtils.lerp(before.length(), ahead.length(), t);
      const bearing = Math.atan2(before.z, before.x);
      const turn = Math.atan2(ahead.z, ahead.x) - bearing;
      const swing = bearing + Math.atan2(Math.sin(turn), Math.cos(turn)) * t;
      const dip = THREE.MathUtils.lerp(Math.asin(before.y / before.length()), Math.asin(ahead.y / ahead.length()), t);
      this.camera.fov = THREE.MathUtils.lerp(fov, this.camera.fov, t);
      this.camera.updateProjectionMatrix();
      this.camera.position.lerpVectors(from, arrive, t);
      this.camera.position.y += Math.sin(t * Math.PI) * Math.min(260, from.distanceTo(arrive) * 0.2);
      this.controls.target
        .set(Math.cos(swing) * Math.cos(dip), Math.sin(dip), Math.sin(swing) * Math.cos(dip))
        .multiplyScalar(reach)
        .add(this.camera.position);
    }
    this.lastChaseTick = performance.now();
    this.camera.lookAt(this.controls.target);
  }

  private syncDriveFx(): void {
    const now = performance.now();
    const dt = this.lastFxTick ? Math.min(0.05, (now - this.lastFxTick) / 1000) : 0.016;
    this.lastFxTick = now;
    const points = ['wheel-rl', 'wheel-rr'].flatMap((id) => {
      const root = this.instances.get(id)?.root;
      if (!root?.visible) return [];
      const pos = root.getWorldPosition(new THREE.Vector3());
      const y = this.hopMm > 1 ? pos.y - 16 : projectRoad(pos.x, pos.z).height + 0.8;
      return [{ x: pos.x, y, z: pos.z }];
    });
    const heading = headingFromYaw(-this.carRoot.rotation.y);
    this.fx.step(dt, points, heading);
    this.road.step(now);
  }

  private snapWheelsToRoad(): void {
    const radius = wheelRadius(this.lastApply?.params ?? {});
    const drops: number[] = [];
    for (const [wheel, ...carried] of CORNERS) {
      const root = this.instances.get(wheel)?.root;
      if (!root?.visible) continue;
      root.updateWorldMatrix(true, true);
      const pos = root.getWorldPosition(new THREE.Vector3());
      const dy = projectRoad(pos.x, pos.z).height + radius + 0.2 - pos.y;
      for (const id of [wheel, ...carried]) {
        const part = this.instances.get(id)?.root;
        if (part?.visible) part.position.y += dy;
      }
      if (wheel.startsWith('wheel-r')) drops.push(dy);
    }
    const axleDrop = drops.length ? drops.reduce((sum, dy) => sum + dy, 0) / drops.length : 0;
    for (const id of ['rear-axle', 'bearings']) {
      const part = this.instances.get(id)?.root;
      if (part) part.position.y += axleDrop;
    }
  }

  carScreenPoint(): { x: number; y: number } {
    return this.worldToScreen(this.carRoot.position.x, 12, this.carRoot.position.z);
  }

  courseScreenLayout(): {
    cones: Array<{ x: number; y: number }>;
    chalk: { left: number; right: number; top: number; bottom: number };
  } {
    const cones = this.course.cones.children.map((cone) => this.worldToScreen(cone.position.x, 8, cone.position.z));
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (let i = 0; i <= 96; i += 1) {
      const sample = figureEightPoint(i / 96);
      const point = this.worldToScreen(sample.x, 0.35, sample.z);
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
    }
    return { cones, chalk: { left, right, top, bottom } };
  }

  private worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    const projected = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((-projected.y + 1) / 2) * rect.height,
    };
  }

  getNoseForward(): { x: number; z: number } {
    const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(this.carRoot.quaternion);
    return { x: nose.x, z: nose.z };
  }

  getCarRotationY(): number {
    return this.carRoot.rotation.y;
  }

  getWheelSpinZ(instanceId = 'wheel-rl'): number | null {
    const item = this.instances.get(instanceId);
    if (!item) return null;
    const euler = new THREE.Euler().setFromQuaternion(item.root.quaternion, 'XYZ');
    return euler.z;
  }

  getLookTarget(): { x: number; y: number; z: number } {
    return { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z };
  }

  pick(clientX: number, clientY: number): { instanceId: string | null; seatId: string | null } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const seatHits = this.raycaster.intersectObjects(this.seats.children, true);
    for (const hit of seatHits) {
      const id = findUserData(hit.object, 'seatId');
      if (id) return { instanceId: null, seatId: id };
    }
    const roots = [...this.instances.values()].map((item) => item.root).filter((root) => root.visible);
    const hits = this.raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      if (!isPickableHit(hit.object)) continue;
      const id = findUserData(hit.object, 'instanceId');
      if (id) return { instanceId: id, seatId: null };
    }
    let nearest: { id: string; dist: number } | null = null;
    for (const item of this.instances.values()) {
      if (!item.root.visible) continue;
      const screen = this.partScreenPoint(item.id);
      if (!screen) continue;
      const dist = Math.hypot(screen.x - clientX, screen.y - clientY);
      if (dist <= 10 && (!nearest || dist < nearest.dist)) nearest = { id: item.id, dist };
    }
    return { instanceId: nearest?.id ?? null, seatId: null };
  }

  pickPort(clientX: number, clientY: number): string | null {
    return this.pick(clientX, clientY).seatId;
  }

  partScreenPoint(instanceId: string): { x: number; y: number } | null {
    const item = this.instances.get(instanceId);
    if (!item || !item.root.visible) return null;
    const world = new THREE.Vector3();
    item.root.getWorldPosition(world);
    const projected = world.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((-projected.y + 1) / 2) * rect.height,
    };
  }

  partWorldPoint(instanceId: string): { x: number; y: number; z: number } | null {
    const item = this.instances.get(instanceId);
    if (!item || !item.root.visible) return null;
    const world = new THREE.Vector3();
    item.root.updateWorldMatrix(true, true);
    item.root.getWorldPosition(world);
    return { x: world.x, y: world.y, z: world.z };
  }

  wheelWorldVertices(instanceId: string): Array<{ x: number; y: number; z: number }> {
    const item = this.instances.get(instanceId);
    if (!item || !item.root.visible) return [];
    const points: Array<{ x: number; y: number; z: number }> = [];
    const world = new THREE.Vector3();
    item.root.updateWorldMatrix(true, true);
    item.root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const position = mesh.geometry?.getAttribute?.('position');
      if (!position) return;
      for (let i = 0; i < position.count; i += 1) {
        world.fromBufferAttribute(position, i);
        mesh.localToWorld(world);
        points.push({ x: world.x, y: world.y, z: world.z });
      }
    });
    return points;
  }

  recordTracks(params: ParamValues, installed: readonly string[]): void {
    const wheels = [
      ['wheel-rl', rearX(params), -halfTrack(params)],
      ['wheel-rr', rearX(params), halfTrack(params)],
      ['wheel-fl', frontX(params), -halfTrack(params)],
      ['wheel-fr', frontX(params), halfTrack(params)],
    ] as const;
    for (const [id, lx, lz] of wheels) {
      if (!installed.includes(id)) continue;
      const world = new THREE.Vector3(lx, 0.08, lz);
      this.carRoot.localToWorld(world);
      const list = this.trackPoints.get(id) ?? [];
      const last = list[list.length - 1];
      if (!last || last.distanceTo(world) > 2.2) {
        list.push(world.clone());
        if (list.length > 280) list.shift();
        this.trackPoints.set(id, list);
        this.syncTrackLine(id, list);
      }
    }
  }

  clearTracks(): void {
    this.trackPoints.clear();
    while (this.tracks.children.length) {
      const child = this.tracks.children[0];
      if (!child) break;
      this.tracks.remove(child);
      disposeObject(child);
    }
    this.trackLines.clear();
  }

  trackCount(): number {
    let n = 0;
    for (const list of this.trackPoints.values()) n += list.length;
    return n;
  }

  resize(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.camera.aspect = w / h;
    if (!this.fall && !this.bump) this.camera.fov = this.framedFov(w, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, true);
    if (this.fall || this.bump) return;
    if ((this.mode === 'drive' || this.follow) && !this.crashCam) {
      this.alignChaseCamera(this.carRoot.position.x, this.carRoot.position.z, -this.carRoot.rotation.y, true);
    } else if (w !== this.framedWidth || h !== this.framedHeight && this.mode !== 'drive') {
      this.applyModeCamera(this.mode, false);
    }
  }

  chassisScreenBox(params: ParamValues, assembled: boolean): { left: number; right: number; top: number; bottom: number } {
    const hx = chassisLength(params) / 2 + 8;
    const hz = assembled ? halfTrack(params) + 8 : chassisWidth(params) / 2;
    const y = assembled ? wheelRadius(params) : chassisCenterY(params);
    const corners: Array<[number, number, number]> = [
      [-hx, y, -hz],
      [hx, y, -hz],
      [hx, y, hz],
      [-hx, y, hz],
      [-hx, y + (assembled ? wheelRadius(params) : 2), -hz],
      [hx, y + (assembled ? wheelRadius(params) : 2), hz],
    ];
    const rect = this.renderer.domElement.getBoundingClientRect();
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const corner of corners) {
      const projected = new THREE.Vector3(corner[0], corner[1], corner[2]).project(this.camera);
      const x = rect.left + ((projected.x + 1) / 2) * rect.width;
      const yPx = rect.top + ((1 - projected.y) / 2) * rect.height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, yPx);
      bottom = Math.max(bottom, yPx);
    }
    return { left, right, top, bottom };
  }

  canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setOrbitEnabled(on: boolean): void {
    this.controls.enabled = on && this.mode !== 'drive';
  }

  pulsePart(_id: string): void {
    /* Calm stage: missing-part cues stay on the ghost socket, never a pulse. */
  }

  overhead(): void {
    this.follow = false;
    this.controls.enabled = false;
    this.animatingCam = false;
    const x = this.carRoot.position.x;
    const z = this.carRoot.position.z;
    this.camera.up.set(1, 0, 0);
    this.camera.position.set(x, 260, z);
    this.controls.target.set(x, 0, z);
    this.camera.lookAt(x, 0, z);
    this.camera.updateProjectionMatrix();
  }

  inspect(kind: 'steering' | 'drive' | 'chassis' | 'seated' | 'assembly', params: ParamValues): void {
    this.follow = false;
    this.controls.enabled = true;
    this.animatingCam = false;
    this.camera.up.set(0, 1, 0);
    const y = params.wheelRadius ?? 18;
    if (kind === 'chassis') {
      this.controls.target.set(-18, 14, 4);
      this.camera.position.set(-96, 48, 62);
    } else if (kind === 'seated') {
      this.controls.target.set(0, y, 0);
      this.camera.position.set(-92, y + 38, 78);
    } else if (kind === 'assembly') {
      this.controls.target.set(-8, 12, -48);
      this.camera.position.set(-86, 46, -8);
    } else if (kind === 'steering') {
      const fx = (params.wheelbase ?? 90) / 2;
      this.controls.target.set(fx - 6, y + 3, -2);
      this.camera.position.set(fx + 18, y + 12, 22);
    } else {
      const rx = -(params.wheelbase ?? 90) / 2;
      this.controls.target.set(rx, y, 22);
      this.camera.position.set(rx - 16, y + 12, 42);
    }
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  private hoverAmount(id: string, now: number): number {
    const started = this.hoverLift.get(id) ?? now;
    if (!this.hoverLift.has(id)) this.hoverLift.set(id, now);
    const t = Math.min(1, (now - started) / 120);
    return 2 * (1 - (1 - t) * (1 - t));
  }

  private spawnRipple(id: string): void {
    const item = this.instances.get(id);
    if (!item) return;
    const world = new THREE.Vector3();
    item.root.getWorldPosition(world);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 4.4, 40),
      new THREE.MeshBasicMaterial({
        color: PALETTE.clayBody,
        transparent: true,
        opacity: 0.82,
        toneMapped: false,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(world.x, 1.2, world.z);
    ring.visible = false;
    ring.userData.born = performance.now() + SETTLE_MS * AIR;
    this.ripples.add(ring);
  }

  private applyModeCamera(mode: LabMode, animate: boolean, ms = 500): void {
    this.camera.up.set(0, 1, 0);
    if (mode === 'drive') {
      const w = this.host.clientWidth || 800;
      const h = this.host.clientHeight || 800;
      this.camera.fov = this.framedFov(w, h);
      this.camera.updateProjectionMatrix();
      this.alignChaseCamera(this.carRoot.position.x, this.carRoot.position.z, -this.carRoot.rotation.y, true);
      this.controls.maxDistance = 980;
      this.animatingCam = false;
      return;
    }
    const w = this.host.clientWidth || 800;
    const h = this.host.clientHeight || 800;
    const aspect = w / Math.max(1, h);
    const portrait = w < 760 || aspect < 0.85;
    this.camera.fov = this.framedFov(w, h);
    this.camera.updateProjectionMatrix();
    this.framedWidth = w;
    this.framedHeight = h;
    if (this.finishedFrame) {
      this.applyFinishedCamera(portrait);
    } else if (this.emptyBench && portrait) {
      this.targetCam.set(214, 142, 242);
      this.targetLook.set(0, 16, 0);
    } else if (this.emptyBench) {
      this.targetCam.set(148, 112, 164);
      this.targetLook.set(0, 2, 0);
    } else if (this.lowView) {
      this.targetCam.set(208, 49, 262);
      this.targetLook.set(0, 24, 0);
    } else if (portrait) {
      this.targetCam.set(292, 178, 328);
      this.targetLook.set(0, 12, 0);
    } else {
      this.targetCam.set(198, 148, 220);
      this.targetLook.set(0, -6, 0);
    }
    this.fitTarget();
    this.onOwnView?.(false);
    this.applyManualOffset();
    this.defaultCam.copy(this.targetCam);
    this.defaultLook.copy(this.targetLook);
    if (animate) this.beginCameraAnim(ms);
    else {
      this.camera.position.copy(this.targetCam);
      this.controls.target.copy(this.targetLook);
      this.camera.lookAt(this.targetLook);
      this.controls.update();
    }
  }

  setOnCameraIdle(handler: (() => void) | null): void {
    this.onCameraIdle = handler;
  }

  getCameraPosition(): { x: number; y: number; z: number } {
    return { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
  }

  getCameraUp(): { x: number; y: number; z: number } {
    return { x: this.camera.up.x, y: this.camera.up.y, z: this.camera.up.z };
  }

  reframe(ms = 500): void {
    this.applyModeCamera(this.mode, true, ms);
  }

  reframeOverview(): void {
    this.follow = false;
    this.applyModeCamera(this.mode === 'drive' ? 'build' : this.mode, true, 350);
  }

  setFinishedFrame(on: boolean): void {
    this.finishedFrame = on;
  }

  frameFinishedCar(ms = 420): void {
    if (this.mode === 'drive') return;
    this.follow = false;
    this.finishedFrame = true;
    this.controls.enabled = true;
    this.applyModeCamera('build', true, ms);
  }

  private applyFinishedCamera(portrait: boolean): void {
    if (portrait) {
      this.targetCam.set(292, 142, 248);
      this.targetLook.set(10, 16, 0);
    } else {
      this.targetCam.set(236, 112, 198);
      this.targetLook.set(12, 12, 0);
    }
    this.fitTarget();
  }

  /** `free` gives the space between the headline and the tray, in page pixels. */
  setFreeSpace(free: () => { top: number; bottom: number }): void {
    this.freeSpace = free;
  }

  /** `handler` hears when a person turns or zooms the view, and when the view goes back to its own framing. */
  setOnOwnView(handler: (own: boolean) => void): void {
    this.onOwnView = handler;
    this.controls.addEventListener('start', () => handler(true));
  }

  /** Moves the next camera position so the whole car sits in the free space, whatever the window size. */
  private fitTarget(): void {
    if (!this.freeSpace) return;
    const height = this.host.clientHeight || 800;
    const { top, bottom } = this.freeSpace();
    const free = bottom - top;
    if (free < 80) return;
    const narrow = (this.host.clientWidth || 800) < height * 0.85;
    const probe = this.camera.clone();
    const away = new THREE.Vector3();
    const up = new THREE.Vector3();
    const point = new THREE.Vector3();
    // Moving the camera changes the perspective a little, so settle in a few passes.
    for (let pass = 0; pass < 4; pass += 1) {
      probe.position.copy(this.targetCam);
      probe.up.set(0, 1, 0);
      probe.lookAt(this.targetLook);
      probe.updateMatrixWorld(true);
      let high = Number.POSITIVE_INFINITY;
      let low = Number.NEGATIVE_INFINITY;
      let side = 0;
      for (const x of [-62, 62]) {
        for (const y of [0, 60]) {
          for (const z of [-41, 41]) {
            point.set(x, y, z).project(probe);
            high = Math.min(high, ((1 - point.y) / 2) * height);
            low = Math.max(low, ((1 - point.y) / 2) * height);
            side = Math.max(side, Math.abs(point.x));
          }
        }
      }
      // A phone has little width to spare, so there the car also comes closer until it fills it.
      const zoom = Math.max(narrow ? 0.4 : 1, (low - high) / free, side / 0.96);
      away.subVectors(this.targetCam, this.targetLook).multiplyScalar(zoom);
      this.targetCam.copy(this.targetLook).add(away);
      const middle = height / 2 + ((high + low) / 2 - height / 2) / zoom;
      const perPixel = (2 * away.length() * Math.tan((probe.fov * Math.PI) / 360)) / height;
      up.setFromMatrixColumn(probe.matrixWorld, 1).multiplyScalar(((top + bottom) / 2 - middle) * perPixel);
      this.targetCam.add(up);
      this.targetLook.add(up);
    }
  }

  cancelCameraEase(): void {
    this.animatingCam = false;
  }

  cameraMovedFromDefault(): boolean {
    if (this.animatingCam) {
      return this.targetCam.distanceTo(this.defaultCam) > 8
        || flatDistance(this.targetLook, this.defaultLook) > 4;
    }
    return this.camera.position.distanceTo(this.defaultCam) > 8
      || flatDistance(this.controls.target, this.defaultLook) > 4;
  }

  private framedFov(width: number, height: number): number {
    const aspect = width / Math.max(1, height);
    if (width < 760 || aspect < 0.85) return 58;
    return 42;
  }

  private applyManualOffset(): void {
    if (!this.manualPanPx) return;
    const height = this.host.clientHeight || 800;
    const dist = this.targetCam.distanceTo(this.targetLook);
    const worldPerPx = (2 * dist * Math.tan((this.camera.fov * Math.PI) / 360)) / height;
    const shift = -this.manualPanPx * worldPerPx;
    const right = new THREE.Vector3().subVectors(this.targetCam, this.targetLook).cross(this.camera.up).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    this.targetLook.addScaledVector(right, shift);
    this.targetCam.addScaledVector(right, shift);
  }

  private beginCameraAnim(ms = 500): void {
    this.camFrom.copy(this.camera.position);
    this.lookFrom.copy(this.controls.target);
    this.camAnimStart = performance.now();
    this.camAnimMs = ms;
    this.animatingCam = true;
  }

  /** Tilts the car with the hill. Only what is left over moves the wheels against the body. */
  setWheelPlants(plants: WheelPlants): void {
    const params = this.lastApply?.params;
    if (!params) return;
    const front = frontX(params);
    const rear = rearX(params);
    const slope = ((plants.fl + plants.fr) / 2 - (plants.rl + plants.rr) / 2) / (front - rear);
    this.hillPitch = Math.atan(slope);
    this.plants = {
      fl: plants.fl - slope * front,
      fr: plants.fr - slope * front,
      rl: plants.rl - slope * rear,
      rr: plants.rr - slope * rear,
    };
  }

  /** Tips the body back under gas and forward under braking, in radians. */
  setLean(pitch: number): void {
    this.leanPitch = pitch;
  }

  setBrake(amount: number): void {
    this.brake = Math.max(0, Math.min(1, amount));
  }

  setSpringPulse(amount: number): void {
    this.springPulse = amount;
  }

  setKartFeel(feel: {
    lookAhead: number;
    fovKick: number;
    roll: number;
    hopMm: number;
    extend: number;
    compress: number;
    spark: 0 | 1 | 2;
    dust: boolean;
  }): void {
    this.lookAhead = feel.lookAhead;
    this.fovKick = feel.fovKick;
    this.rollLean = feel.roll;
    this.hopMm = feel.hopMm;
    this.hopExtend = feel.extend;
    this.landCompress = feel.compress;
    this.fx.setLive(feel.spark, feel.dust);
  }

  fitAudit(): { chassisDeckTopY: number; potato: boolean } | null {
    const deck = this.instances.get('chassis')?.root.getObjectByName('chassis-deck');
    if (!deck) return null;
    const deckBox = new THREE.Box3().setFromObject(deck);
    let potato = false;
    this.carRoot.traverse((node) => {
      if (/potato|helmet/i.test(node.name)) potato = true;
    });
    return { chassisDeckTopY: deckBox.max.y, potato: potato || this.driver.children.length > 0 };
  }

  roadSummary(): { visible: boolean; curb: boolean; asphalt: boolean; boosts: number; finish: boolean } {
    return {
      visible: this.road.visible,
      curb: Boolean(this.road.root.getObjectByName('stone-curb')),
      asphalt: Boolean(this.road.root.getObjectByName('asphalt')),
      boosts: this.road.root.getObjectByName('boost-strips')?.children.length ?? 0,
      finish: Boolean(this.road.root.getObjectByName('start-finish')),
    };
  }

  roadContact(): Array<{ id: string; wheelBottomY: number; roadTopY: number }> {
    const ids = ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'];
    const rows = [];
    for (const id of ids) {
      const root = this.instances.get(id)?.root;
      if (!root) continue;
      const box = new THREE.Box3().setFromObject(root, true);
      const pos = root.getWorldPosition(new THREE.Vector3());
      rows.push({ id, wheelBottomY: box.min.y, roadTopY: projectRoad(pos.x, pos.z).height });
    }
    return rows;
  }

  mechanismSample(): {
    coil: number;
    motor: number;
    rackZ: number;
    knuckle: number;
    caliper: number;
    shaft: number;
    pulse: number;
    chassisY: number;
  } {
    const coil = this.instances.get('susp-fl')?.root.getObjectByName('coil');
    const motor = this.instances.get('motor')?.root.getObjectByName('motor-shaft');
    const rack = this.instances.get('rack')?.root;
    const knuckle = this.instances.get('knuckle-l')?.root;
    const pad = this.instances.get('caliper-fl')?.root.getObjectByName('caliper-pad');
    const shaft = this.instances.get('driveshaft')?.root;
    return {
      coil: coil?.scale.y ?? 0,
      motor: motor?.rotation.x ?? 0,
      rackZ: rack?.position.z ?? 0,
      knuckle: knuckle?.rotation.y ?? 0,
      caliper: pad?.position.x ?? 0,
      shaft: shaft?.quaternion.x ?? 0,
      pulse: this.springPulse,
      chassisY: this.instances.get('chassis')?.root.position.y ?? 0,
    };
  }

  private plantFor(id: string): number {
    if (id === 'rear-axle' || id === 'bearings') return (this.plants.rl + this.plants.rr) / 2;
    if (id === 'wheel-fl' || id === 'rotor-fl' || id === 'hub-fl' || id === 'caliper-fl' || id === 'susp-fl' || id === 'knuckle-l' || id === 'kingpin-l') return this.plants.fl;
    if (id === 'wheel-fr' || id === 'rotor-fr' || id === 'hub-fr' || id === 'caliper-fr' || id === 'susp-fr' || id === 'knuckle-r' || id === 'kingpin-r') return this.plants.fr;
    if (id === 'wheel-rl' || id === 'rotor-rl' || id === 'hub-rl' || id === 'caliper-rl' || id === 'susp-rl') return this.plants.rl;
    if (id === 'wheel-rr' || id === 'rotor-rr' || id === 'hub-rr' || id === 'caliper-rr' || id === 'susp-rr') return this.plants.rr;
    return 0;
  }

  private pulseDrop(id: string): number {
    if (this.springPulse === 0) return 0;
    if (id === 'chassis' || id === 'cradle' || id === 'body' || id === 'battery' || id === 'motor' || id === 'column' || id === 'steer-wheel' || id === 'rack' || id === 'caps') {
      return this.springPulse * 2.6;
    }
    return 0;
  }

  private spinMechanisms(root: THREE.Object3D, id: string, state: MotionState): void {
    const deg = Math.PI / 180;
    const spin = (state.readouts.wheelRotationDeg ?? 0) * deg;
    if (id === 'steer-pinion') {
      const rad = (state.readouts.steerPinionDeg ?? 0) * deg;
      root.traverse((child) => {
        if (child !== root && child.name === 'steer-pinion') child.rotation.y = rad;
      });
    }
    const plant = this.plantFor(id);
    root.traverse((child) => {
      if (child.name === 'motor-shaft') child.rotation.x = spin;
      if (child.name === 'diff-gear') child.rotation.y = spin * 0.55;
      if (child.name === 'coil') {
        const side = id.endsWith('l') ? -1 : id.endsWith('r') ? 1 : 0;
        const squash = side * this.rollLean * 2.6;
        child.scale.y = Math.max(0.48, 1 + plant / 12 + this.hopExtend * 0.55 - (this.landCompress + this.springPulse) * 0.38 - squash);
      }
      if (child.name === 'caliper-pad') {
        if (child.userData.baseX === undefined) child.userData.baseX = child.position.x;
        const base = Number(child.userData.baseX);
        const sign = Math.sign(base || 1);
        child.position.x = base - sign * this.brake * 1.2;
      }
    });
  }

  /** The empty bench has a soft shadow where the frame goes. */
  private syncSeats(params: ParamValues, view: ViewportBuildView): void {
    while (this.seats.children.length) {
      const child = this.seats.children[0];
      if (!child) break;
      this.seats.remove(child);
      disposeObject(child);
    }
    if (view.mode !== 'build' || this.handoverActive || view.installed.includes('chassis')) return;
    const contact = contactShadow(chassisLength(params) * 1.3, chassisWidth(params) * 1.5);
    contact.position.y = 0.3;
    this.seats.add(contact);
  }

  /** The whole car gives under a part that lands on it. */
  private thump(now: number): void {
    const since = (now - this.landsAt) / 1000;
    const calm = this.mode !== 'build' || this.handoverActive || since < 0 || since > 0.7 || prefersReducedMotion();
    const give = calm ? 0 : Math.exp(-7 * since) * Math.cos(since * 24) * 0.075;
    this.carRoot.scale.set(1 + give * 0.35, 1 - give, 1 + give * 0.35);
  }

  /** The gray shapes breathe slowly, and step aside while a wrong part is being tried. */
  private showMissing(now: number): void {
    const view = this.lastApply?.view;
    if (!view || view.mode !== 'build') return;
    const glow = 0.5 - Math.cos(now / 420) * 0.5;
    for (const id of view.missing) {
      const root = this.instances.get(id)?.root;
      if (!root || view.installed.includes(id)) continue;
      root.visible = !this.tryout.active;
      root.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
          child.material.color.lerpColors(MISSING_PALE, MISSING_DARK, glow);
        }
      });
    }
  }

  private syncTrackLine(id: string, points: THREE.Vector3[]): void {
    if (points.length < 2) return;
    const existing = this.trackLines.get(id);
    if (existing) {
      this.tracks.remove(existing);
      disposeObject(existing);
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), 0.85, 5, false),
      new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.95, metalness: 0 }),
    );
    mesh.receiveShadow = true;
    this.tracks.add(mesh);
    this.trackLines.set(id, mesh);
  }

  private tick(): void {
    const now = performance.now();
    const wasSettling = this.settle.size > 0;
    for (const [id, started] of this.settle) {
      if (now - started >= SETTLE_MS) this.settle.delete(id);
    }
    for (let i = this.ripples.children.length - 1; i >= 0; i -= 1) {
      const ring = this.ripples.children[i];
      if (!ring) continue;
      const born = Number(ring.userData.born ?? now);
      const t = (now - born) / 250;
      if (t >= 1) {
        this.ripples.remove(ring);
        disposeObject(ring);
        continue;
      }
      ring.visible = t >= 0;
      if (t < 0) continue;
      ring.scale.setScalar(1 + t * 3.2);
      const mat = (ring as THREE.Mesh).material;
      if (mat instanceof THREE.MeshBasicMaterial) mat.opacity = 0.7 * (1 - t);
    }
    if (this.lastApply && (wasSettling || this.settle.size > 0 || this.ripples.children.length)) {
      const saved = this.lastApply;
      this.apply(saved.build, saved.params, saved.state, 0, saved.view);
    }
    this.showMissing(now);
    this.thump(now);
    const lean = this.tryout.step(now);
    if (lean || this.shaking) {
      this.carRoot.rotation.x = lean;
      this.shaking = lean !== 0;
    }
    if (this.handoverEase !== 'none' && !this.follow && !this.crashCam) {
      if (this.handoverEase === 'arc') this.applyHandoverArc(easeSoft(this.handoverCamT));
      else {
        this.camera.position.lerpVectors(this.handoverCamFrom, this.handoverCamTo, this.handoverCamT);
        this.controls.target.lerpVectors(this.handoverLookFrom, this.handoverLookTo, this.handoverCamT);
      }
      this.camera.lookAt(this.controls.target);
    } else if (this.animatingCam && !this.follow && !this.crashCam) {
      const t = Math.min(1, (now - this.camAnimStart) / this.camAnimMs);
      const eased = cubicBezier(t);
      this.camera.position.lerpVectors(this.camFrom, this.targetCam, eased);
      this.controls.target.lerpVectors(this.lookFrom, this.targetLook, eased);
      if (t >= 1) {
        this.animatingCam = false;
        this.camera.position.copy(this.targetCam);
        this.controls.target.copy(this.targetLook);
        this.onCameraIdle?.();
      }
    }
    if (this.inspectHold) {
      this.camera.up.set(0, 1, 0);
      if (Math.abs(this.inspectHold.pos.x) < 0.2 && Math.abs(this.inspectHold.pos.z) < 0.2) this.camera.up.set(0, 0, -1);
      this.camera.position.copy(this.inspectHold.pos);
      this.controls.target.copy(this.inspectHold.look);
      this.camera.lookAt(this.inspectHold.look);
      this.floor.visible = !this.inspectHold.hideFloor && this.mode !== 'drive';
    }
    else if (!this.follow && this.handoverEase === 'none') this.controls.update();
    if (this.road.visible) this.road.step(now);
    if (this.yardSale) this.stepYardSale(this.yardSlow ? 0.2 / 60 : 1 / 60);
    if (!this.heroCapture) this.renderer.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
    if (this.captureFrames) {
      if (this.lastFrameAt) this.frameTimes.push(now - this.lastFrameAt);
      this.lastFrameAt = now;
    }
  }

  warmupDrive(): void {
    if (this.driveWarmed) return;
    const roadWas = this.road.visible;
    const floorWas = this.floor.visible;
    this.road.setVisible(true);
    this.floor.visible = true;
    this.road.setStripReveal(0, 0, 80, 12, true);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.road.setReveal(1e6, 0, 0, false);
    this.road.setVisible(roadWas);
    this.floor.visible = floorWas;
    this.driveWarmed = true;
  }

  beginHandover(x: number, z: number): void {
    this.handoverActive = true;
    this.handoverCamFrom.set(this.camera.position.x - x, this.camera.position.y, this.camera.position.z - z);
    this.handoverLookFrom.set(this.controls.target.x - x, this.controls.target.y, this.controls.target.z - z);
    this.finishedFrame = true;
    this.follow = false;
    this.controls.enabled = false;
    this.animatingCam = false;
    this.handoverEase = 'none';
    this.roadRide = true;
    this.seats.visible = true;
    this.setCueFade(1);
    this.handoverCamLocked = false;
    this.captureFrames = true;
    this.frameTimes = [];
    this.lastFrameAt = 0;
  }

  hideBuildCues(): void {
    this.seats.visible = false;
    this.setCueFade(0);
  }

  setCueFade(amount: number): void {
    const opacity = Math.min(1, Math.max(0, amount));
    this.seats.visible = opacity > 0.02;
    this.seats.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const mat = mesh.material;
      if (!mat) return;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const item of mats) {
        if (!('opacity' in item)) continue;
        if (item.userData.baseOpacity === undefined) item.userData.baseOpacity = item.opacity;
        item.transparent = true;
        item.opacity = Number(item.userData.baseOpacity) * opacity;
      }
    });
  }

  showBuildCues(): void {
    this.seats.visible = true;
  }

  /**
   * One camera move from wherever the view was when the last part landed to behind the moving car.
   * `t` runs over the whole drive-off, and `rolling` over the part where the car moves.
   */
  frameDriveOff(t: number, rolling: number, x: number, z: number, yaw: number): void {
    const chase = this.chasePose(x, z, yaw);
    this.handoverCamTo.copy(chase.cam);
    this.handoverLookTo.copy(chase.look);
    this.handoverCarNow.set(x, 0, z);
    this.handoverCamT = Math.min(1, Math.max(0, t));
    this.handoverEase = 'arc';
    if (rolling > 0) this.applyRoadReveal(Math.min(1, rolling), x, z);
    else this.lastTaterTick = performance.now();
    this.setCueFade(1 - t * 6);
  }

  frameHandoverReduced(t: number, x: number, z: number, yaw: number): void {
    const chase = this.chasePose(x, z, yaw);
    if (!this.handoverCamLocked) {
      this.handoverCamFrom.copy(this.camera.position);
      this.handoverLookFrom.copy(this.controls.target);
      this.handoverCamLocked = true;
    }
    this.handoverCamTo.copy(chase.cam);
    this.handoverLookTo.copy(chase.look);
    this.handoverCamT = Math.min(1, Math.max(0, t));
    this.handoverEase = 'linear';
    this.road.setVisible(true);
    this.floor.visible = t < 1;
    this.roadRide = t > 0.45;
    this.road.setReveal(1e6, x, z, false);
  }

  /** Gives the camera to the drive without a jump, even when the drive-off is skipped halfway. */
  arriveOnRoad(glide: boolean): void {
    const from = this.camera.position.clone();
    const look = this.controls.target.clone();
    this.setMode('drive', false);
    if (!glide) return;
    this.camera.position.copy(from);
    this.controls.target.copy(look);
    this.camera.lookAt(look);
    this.glideFrom = performance.now();
  }

  finishHandoverScene(): void {
    this.handoverActive = false;
    this.handoverEase = 'none';
    this.captureFrames = false;
    this.roadRide = true;
    this.floor.visible = false;
    this.road.setVisible(true);
    this.road.setReveal(1e6, 0, 0, false);
    this.seats.visible = true;
  }

  handoverFrameTimes(): number[] {
    return [...this.frameTimes];
  }

  carScale(): { x: number; y: number; z: number } {
    return { x: this.carRoot.scale.x, y: this.carRoot.scale.y, z: this.carRoot.scale.z };
  }

  carWorldSize(): { x: number; y: number; z: number } {
    const box = new THREE.Box3().setFromObject(this.carRoot);
    const size = box.getSize(new THREE.Vector3());
    return { x: size.x, y: size.y, z: size.z };
  }

  private chasePose(x: number, z: number, yaw: number): { cam: THREE.Vector3; look: THREE.Vector3 } {
    const aspect = this.camera.aspect || 1;
    const portrait = aspect < 1 || (this.host.clientWidth || 800) < 760;
    const back = portrait ? 340 : 292;
    const height = portrait ? 168 : 132;
    const ahead = portrait ? 96 : 168;
    const lookY = portrait ? 20 : 18;
    const offset = chaseCameraOffset(yaw, back);
    const heading = headingFromYaw(yaw);
    return {
      cam: new THREE.Vector3(x + offset.x, height, z + offset.z),
      look: new THREE.Vector3(x + heading.x * ahead, lookY, z + heading.z * ahead),
    };
  }

  /** One brush stroke up the middle behind Tater's broom, which then opens out into the whole road. */
  private applyRoadReveal(t: number, x: number, z: number): void {
    const painted = this.tater.paintRoad(t, projectRoad(x, z).s, this.taterTime());
    const open = easeInOut((t - 0.3) / 0.6);
    const along = Math.max(20, painted) + easeInOut((t - 0.22) / 0.4) * roadLength() * 0.5;
    const halfWidth = 6 + open * (roadHalfWidth(68) + 54);
    this.road.setVisible(true);
    this.floor.visible = false;
    this.road.setStripReveal(x, z, along, halfWidth, t < 0.999);
  }

  private taterTime(): number {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTaterTick) / 1000));
    this.lastTaterTick = now;
    return dt;
  }

  /** Brings Tater in on the first quiet moment, long before the car is finished. */
  loadCrew(): Promise<void> {
    return this.tater.load(`${import.meta.env.BASE_URL}tater.glb`);
  }

  sendTaterOff(): void {
    const { x, z } = this.carRoot.position;
    this.tater.flyOff(this.taterTime(), projectRoad(x, z).s);
  }

  /** Turns around the car as it moves, so the car stays the anchor of the shot. */
  private applyHandoverArc(eased: number): void {
    const car = this.handoverCarNow;
    const from = this.handoverCamFrom;
    const to = this.handoverCamTo.clone().sub(car);
    const startAngle = Math.atan2(from.z, from.x);
    let turn = Math.atan2(to.z, to.x) - startAngle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const angle = startAngle + turn * eased;
    const radius = THREE.MathUtils.lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), eased);
    const height = THREE.MathUtils.lerp(from.y, to.y, eased);
    this.camera.position.set(car.x + Math.cos(angle) * radius, height, car.z + Math.sin(angle) * radius);
    this.controls.target.lerpVectors(this.handoverLookFrom, this.handoverLookTo.clone().sub(car), eased).add(car);
  }

}

/** Ignores height, because the bench levels the view on the deck by itself. */
function flatDistance(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** How far a part still is from its place: it falls faster and faster, lands, and hops once. */
function dropLeft(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  if (x < AIR) return 1 - (x / AIR) ** 2;
  return Math.sin(((x - AIR) / (1 - AIR)) * Math.PI) * 0.07;
}

function cubicBezier(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function makeDriveMarks(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({
    color: PALETTE.ink,
    transparent: true,
    opacity: 0.045,
  });
  for (let i = -4; i <= 4; i += 1) {
    const points = [new THREE.Vector3(-400, 0.2, i * 80), new THREE.Vector3(400, 0.2, i * 80)];
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
    const cross = [new THREE.Vector3(i * 80, 0.2, -400), new THREE.Vector3(i * 80, 0.2, 400)];
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cross), material));
  }
  return group;
}

function isPickableHit(object: THREE.Object3D): boolean {
  if (!object.visible) return false;
  if (object instanceof THREE.Line || object instanceof THREE.LineLoop || object instanceof THREE.LineSegments) return false;
  if (object instanceof THREE.Mesh) {
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    if (mats.every((mat) => mat.transparent && mat.opacity <= 0.01)) return false;
  }
  return true;
}

function findUserData(object: THREE.Object3D, key: string): string | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const value = current.userData[key];
    if (typeof value === 'string') return value;
    current = current.parent;
  }
  return null;
}

function roleFor(category: string, instanceId: string): MaterialRole {
  if (instanceId === 'body') return 'body';
  if (instanceId.startsWith('hub-')) return 'hub';
  if (category === 'wheel') return 'wheel';
  if (category === 'axle') return 'hub';
  if (instanceId.startsWith('clip') || category === 'fastener') return 'clip';
  if (category === 'steering') return 'steering';
  if (category === 'drive') return 'metal';
  return 'structure';
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child.userData.shared) return;
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) mat.dispose();
    }
  });
}

export { wheelRadius };
