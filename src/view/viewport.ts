import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { requirePart } from '../framework/parts-lookup';
import { ThreeSink, type MaterialRole } from '../framework/sink-three';
import type { AssemblyBuild, MotionState, ParamValues } from '../framework/types';
import { DEFAULT_CLEARANCE } from '../framework/types';
import { instanceParams } from '../engine/assembly';
import { solveAssembly } from '../engine/assembly';
import { benchPose, seatSlideOffset } from '../engine/bench';
import { isInstanceId, mountTargets, type InstanceId } from '../engine/build-flow';
import { chassisCenterY, halfTrack, rearX, frontX, wheelRadius } from '../engine/layout';
import { chaseCameraOffset, threeRotationYFromYaw } from '../engine/drive-heading';
import { PALETTE } from './palette';

export type ViewPreset = 'three-quarter' | 'top' | 'front';
export type LabMode = 'bench' | 'drive';

export interface ViewportBuildView {
  installed: readonly string[];
  selected: InstanceId | null;
  justPlaced: string | null;
  mode: LabMode;
}

interface InstanceView {
  id: string;
  root: THREE.Object3D;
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
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly benchMat: THREE.Mesh;
  private readonly assemblyMat: THREE.Mesh;
  private readonly floor: THREE.Mesh;
  private readonly grid: THREE.GridHelper;
  private settle = new Map<string, number>();
  private explode = 0;
  private ghost = false;
  private mode: LabMode = 'bench';
  private targetCam = new THREE.Vector3(168, 92, 188);
  private targetLook = new THREE.Vector3(-10, 10, -40);
  private animatingCam = false;
  private follow = false;
  private trackPoints = new Map<string, THREE.Vector3[]>();
  private trackLines = new Map<string, THREE.Mesh>();
  private pulseId: string | null = null;
  private pulseUntil = 0;
  private lastApply: {
    build: AssemblyBuild;
    params: ParamValues;
    state: MotionState;
    view: ViewportBuildView;
  } | null = null;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(PALETTE.washi, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 1400);
    this.camera.position.copy(this.targetCam);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(this.targetLook);
    this.controls.minDistance = 60;
    this.controls.maxDistance = 520;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.cursorStyle = 'grab';

    this.scene.background = new THREE.Color(PALETTE.washi);
    this.scene.fog = new THREE.Fog(PALETTE.washi, 380, 780);

    const hemi = new THREE.HemisphereLight(0xf6f3ec, 0xc4a574, 0.92);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff6e4, 1.05);
    key.position.set(80, 140, 40);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 420;
    key.shadow.camera.left = -180;
    key.shadow.camera.right = 180;
    key.shadow.camera.top = 180;
    key.shadow.camera.bottom = -180;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xead7ac, 0.32);
    fill.position.set(-70, 50, -80);
    this.scene.add(fill);

    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(420, 72),
      new THREE.MeshStandardMaterial({ color: PALETTE.washi, roughness: 0.96, metalness: 0 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.benchMat = new THREE.Mesh(
      new THREE.BoxGeometry(230, 1.2, 92),
      new THREE.MeshStandardMaterial({ color: PALETTE.birch, roughness: 0.9, metalness: 0 }),
    );
    this.benchMat.position.set(0, 0.4, -118);
    this.benchMat.receiveShadow = true;
    this.scene.add(this.benchMat);

    this.assemblyMat = new THREE.Mesh(
      new THREE.BoxGeometry(168, 1.1, 118),
      new THREE.MeshStandardMaterial({ color: PALETTE.butteryCream, roughness: 0.92, metalness: 0 }),
    );
    this.assemblyMat.position.set(0, 0.35, 0);
    this.assemblyMat.receiveShadow = true;
    this.scene.add(this.assemblyMat);

    this.grid = new THREE.GridHelper(640, 32, PALETTE.toastedRusset, PALETTE.hairline);
    this.grid.position.y = 0.04;
    const gridMats = Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material];
    for (const mat of gridMats) {
      mat.transparent = true;
      mat.opacity = 0.34;
    }
    this.scene.add(this.grid);

    this.carRoot.name = 'car-root';
    this.scene.add(this.carRoot);
    this.seats.name = 'seat-cues';
    this.scene.add(this.seats);
    this.tracks.name = 'tire-tracks';
    this.scene.add(this.tracks);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.tick());
  }

  setExplode(amount: number): void {
    this.explode = amount;
  }

  setGhost(on: boolean): void {
    this.ghost = on;
  }

  setMode(mode: LabMode): void {
    this.mode = mode;
    this.follow = mode === 'drive';
    this.controls.enabled = mode !== 'drive';
    this.benchMat.visible = mode === 'bench';
    this.assemblyMat.visible = mode === 'bench';
    if (mode === 'drive') {
      this.camera.position.set(-180, 120, 40);
      this.controls.target.set(0, 12, 0);
      this.camera.lookAt(0, 12, 0);
      this.controls.maxDistance = 520;
    } else {
      this.targetCam.set(168, 92, 188);
      this.targetLook.set(-10, 10, -40);
      this.animatingCam = true;
    }
  }

  setPreset(preset: ViewPreset): void {
    if (preset === 'top') {
      this.targetCam.set(0, 210, 0.1);
      this.targetLook.set(0, 8, this.mode === 'bench' ? -40 : 0);
    } else if (preset === 'front') {
      this.targetCam.set(170, 42, 0);
      this.targetLook.set(10, 14, 0);
    } else if (this.mode === 'drive') {
      this.targetCam.set(90, 70, 130);
      this.targetLook.set(0, 12, 0);
    } else {
      this.targetCam.set(168, 92, 188);
      this.targetLook.set(-10, 10, -40);
    }
    this.animatingCam = true;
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
    if (view.justPlaced) this.settle.set(view.justPlaced, performance.now());
    this.lastApply = { build, params, state, view: { ...view, justPlaced: null } };
    this.mode = view.mode;

    for (const inst of build.parts) {
      const item = this.instances.get(inst.id);
      if (!item) continue;
      const onCar = installed.has(inst.id);
      item.root.visible = view.mode === 'bench' || onCar;
      if (!item.root.visible) continue;

      if (onCar) {
        if (item.root.parent !== this.carRoot) this.carRoot.add(item.root);
        const pose = state.transforms[inst.id];
        if (!pose) continue;
        const settle = this.settle.get(inst.id);
        const slide = settle === undefined ? [0, 0, 0] : seatSlideOffset(isInstanceId(inst.id) ? inst.id : 'chassis');
        const t = settle === undefined ? 1 : Math.min(1, (performance.now() - settle) / 260);
        const explode = this.explode;
        item.root.position.set(
          pose.position[0] * (1 + explode * 0.55) + slide[0] * (1 - t),
          pose.position[1] + slide[1] * (1 - t) + explode * (inst.id === 'chassis' ? -8 : 10),
          pose.position[2] * (1 + explode * 0.7) + slide[2] * (1 - t),
        );
        item.root.quaternion.set(pose.rotation[0], pose.rotation[1], pose.rotation[2], pose.rotation[3]);
        this.spinMechanisms(item.root, inst.id, state);
      } else {
        if (item.root.parent !== this.scene) this.scene.add(item.root);
        const bench = isInstanceId(inst.id) ? benchPose(inst.id, params) : benchPose('chassis', params);
        const lift = view.selected === inst.id ? 10 : 0;
        item.root.position.set(bench.position[0], bench.position[1] + lift, bench.position[2]);
        item.root.quaternion.set(bench.rotation[0], bench.rotation[1], bench.rotation[2], bench.rotation[3]);
      }

      item.root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const ghostChassis = this.ghost && inst.id === 'chassis';
            mat.transparent = ghostChassis;
            mat.opacity = ghostChassis ? 0.3 : 1;
            const pulsing = this.pulseId === inst.id && performance.now() < this.pulseUntil;
            mat.emissive = new THREE.Color(pulsing ? '#D4A13E' : '#000000');
            mat.emissiveIntensity = pulsing ? 0.22 : 0;
            mat.depthWrite = !ghostChassis;
          }
        }
      });
    }

    this.syncSeats(build, params, state, view);
    if (view.mode === 'bench') {
      this.controls.target.y = Math.max(10, chassisCenterY(params) + 2);
    }
  }

  setCarPose(x: number, z: number, yaw: number, lean = 0): void {
    const rotationY = threeRotationYFromYaw(yaw);
    this.carRoot.position.set(x, 0, z);
    this.carRoot.rotation.set(lean, rotationY, 0);
    this.seats.position.set(x, 0, z);
    this.seats.rotation.set(0, rotationY, 0);
    if (this.follow) {
      const chase = chaseCameraOffset(yaw);
      this.controls.target.set(x, 12, z);
      this.camera.position.set(x + chase.x, 118, z + chase.z);
      this.camera.lookAt(x, 12, z);
    }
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
      const id = findUserData(hit.object, 'instanceId');
      if (id) return { instanceId: id, seatId: null };
    }
    return { instanceId: null, seatId: null };
  }

  pickPort(clientX: number, clientY: number): string | null {
    return this.pick(clientX, clientY).seatId;
  }

  seatWorld(portId: string): [number, number, number] | null {
    const marker = this.seats.children.find((child) => child.userData.seatId === portId);
    if (!marker) return null;
    const world = new THREE.Vector3();
    marker.getWorldPosition(world);
    return [world.x, world.y, world.z];
  }

  portScreenPoint(portId: string): { x: number; y: number } | null {
    const marker = this.seats.children.find((child) => child.userData.seatId === portId);
    if (!marker) return null;
    const world = new THREE.Vector3();
    marker.getWorldPosition(world);
    const projected = world.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((-projected.y + 1) / 2) * rect.height,
    };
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
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, true);
  }

  canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setOrbitEnabled(on: boolean): void {
    this.controls.enabled = on && this.mode !== 'drive';
  }

  pulsePart(id: string): void {
    this.pulseId = id;
    this.pulseUntil = performance.now() + 900;
  }

  inspect(kind: 'steering' | 'drive' | 'chassis' | 'seated' | 'assembly', params: ParamValues): void {
    this.follow = false;
    this.controls.enabled = true;
    this.animatingCam = false;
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

  private spinMechanisms(root: THREE.Object3D, id: string, state: MotionState): void {
    const deg = Math.PI / 180;
    if (id === 'steer-pinion') {
      const rad = (state.readouts.steerPinionDeg ?? 0) * deg;
      root.traverse((child) => {
        if (child !== root && child.name === 'steer-pinion') child.rotation.y = rad;
      });
    }
  }

  private syncSeats(
    build: AssemblyBuild,
    params: ParamValues,
    state: MotionState,
    view: ViewportBuildView,
  ): void {
    while (this.seats.children.length) {
      const child = this.seats.children[0];
      if (!child) break;
      this.seats.remove(child);
      disposeObject(child);
    }
    if (!view.selected || view.mode !== 'bench') return;
    const assembly = solveAssembly(build, params);
    for (const target of mountTargets(view.selected)) {
      const cue = makeSeatCue();
      cue.userData.seatId = target.id;
      if (target.id === 'workbench') {
        cue.position.set(0, 1.1, 0);
      } else {
        const port = assembly.ports[target.instance]?.[target.port];
        const pose = state.transforms[target.instance] ?? assembly.poses[target.instance];
        if (port) {
          const host = state.transforms[target.instance];
          const rest = assembly.poses[target.instance];
          const point = host && rest ? followHost(port.position, rest, host) : port.position;
          const lift = target.port === 'kingpin-l' || target.port === 'kingpin-r' || target.port === 'steer-mount' ? 3.4 : 0;
          cue.position.set(point[0], point[1] + lift, point[2]);
          const axis = new THREE.Vector3(port.axis[0], port.axis[1], port.axis[2]).normalize();
          const guide = cue.getObjectByName('seat-guide');
          if (guide && axis.lengthSq() > 0.5) guide.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
        } else if (pose) cue.position.set(pose.position[0], pose.position[1], pose.position[2]);
      }
      this.seats.add(cue);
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
      new THREE.MeshStandardMaterial({ color: PALETTE.charcoal, roughness: 0.95, metalness: 0 }),
    );
    mesh.receiveShadow = true;
    this.tracks.add(mesh);
    this.trackLines.set(id, mesh);
  }

  private tick(): void {
    const wasSettling = this.settle.size > 0;
    for (const [id, started] of this.settle) {
      if (performance.now() - started >= 260) this.settle.delete(id);
    }
    if (this.lastApply && wasSettling) {
      const saved = this.lastApply;
      this.apply(saved.build, saved.params, saved.state, 0, saved.view);
    }
    if (this.animatingCam && !this.follow) {
      this.camera.position.lerp(this.targetCam, 0.12);
      this.controls.target.lerp(this.targetLook, 0.12);
      if (this.camera.position.distanceTo(this.targetCam) < 0.4) this.animatingCam = false;
    }
    if (!this.follow) this.controls.update();
    for (const cue of this.seats.children) {
      const ring = cue.getObjectByName('seat-ring');
      if (ring) ring.quaternion.copy(this.camera.quaternion);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

function followHost(
  world: readonly [number, number, number],
  rest: { position: readonly [number, number, number]; rotation: readonly [number, number, number, number] },
  host: { position: readonly [number, number, number]; rotation: readonly [number, number, number, number] },
): [number, number, number] {
  const local = new THREE.Vector3(world[0] - rest.position[0], world[1] - rest.position[1], world[2] - rest.position[2]);
  const restQ = new THREE.Quaternion(rest.rotation[0], rest.rotation[1], rest.rotation[2], rest.rotation[3]);
  local.applyQuaternion(restQ.invert());
  const hostQ = new THREE.Quaternion(host.rotation[0], host.rotation[1], host.rotation[2], host.rotation[3]);
  local.applyQuaternion(hostQ);
  return [host.position[0] + local.x, host.position[1] + local.y, host.position[2] + local.z];
}

function makeSeatCue(): THREE.Group {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.22, 8, 24),
    new THREE.MeshStandardMaterial({
      color: PALETTE.goldenStarch,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  ring.name = 'seat-ring';
  const guide = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 12, 0), new THREE.Vector3(0, 0, 0)]),
    new THREE.LineDashedMaterial({ color: PALETTE.goldenStarch, dashSize: 1.1, gapSize: 0.7 }),
  );
  guide.name = 'seat-guide';
  guide.computeLineDistances();
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(8, 10, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  group.add(ring, guide, hit);
  return group;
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
  if (category === 'wheel') return 'wheel';
  if (category === 'axle') return 'axle';
  if (instanceId.startsWith('clip')) return 'clip';
  if (category === 'fastener') return 'metal';
  if (category === 'steering') return 'metal';
  if (category === 'drive') return 'metal';
  return 'structure';
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) mat.dispose();
    }
  });
}

export { wheelRadius };
