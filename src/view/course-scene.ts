import * as THREE from 'three';
import {
  BARRIER_X,
  CONE_A,
  CONE_B,
  CONE_BASE_RADIUS_MM,
  CONE_HEIGHT_MM,
  CONE_RIGHTING_S,
  CONE_TILT_RAD,
  figureEightPoint,
} from '../engine/course';
import { PALETTE } from './palette';

interface ConeState {
  root: THREE.Group;
  tiltX: number;
  tiltZ: number;
  velX: number;
  velZ: number;
}

interface ChunkState {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
}

export class CourseScene {
  readonly root = new THREE.Group();
  readonly cones = new THREE.Group();
  readonly chalk = new THREE.Group();
  readonly crash = new THREE.Group();
  private readonly coneStates: ConeState[] = [];
  private readonly chunks: ChunkState[] = [];
  private barrier: THREE.Group | null = null;
  private potato: THREE.Group | null = null;
  private potatoVisible = false;
  private potatoLaunched = false;
  visible = false;

  constructor() {
    this.root.name = 'drive-course';
    this.cones.name = 'studio-cones';
    this.chalk.name = 'chalk-figure-eight';
    this.crash.name = 'crash-stage';
    this.root.add(this.cones, this.chalk, this.crash);
    this.buildCones();
    this.buildChalk();
    this.root.visible = false;
    this.crash.visible = false;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.root.visible = on || this.crash.visible;
    this.cones.visible = on;
    this.chalk.visible = on;
  }

  setCrashVisible(on: boolean): void {
    this.crash.visible = on;
    this.root.visible = this.visible || on;
    if (!on) this.clearCrash();
  }

  bumpCones(carX: number, carZ: number, headingX: number, headingZ: number): void {
    if (!this.cones.visible) return;
    for (const cone of this.coneStates) {
      const dx = cone.root.position.x - carX;
      const dz = cone.root.position.z - carZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 46) continue;
      const awayX = dist > 0.001 ? dx / dist : headingX;
      const awayZ = dist > 0.001 ? dz / dist : headingZ;
      cone.tiltX = awayZ * CONE_TILT_RAD;
      cone.tiltZ = -awayX * CONE_TILT_RAD;
      cone.velX = awayZ * 1.8;
      cone.velZ = -awayX * 1.8;
    }
  }

  step(dt: number): void {
    const omega = (2 * Math.PI) / CONE_RIGHTING_S;
    const damp = 4.2;
    for (const cone of this.coneStates) {
      cone.velX += (-omega * omega * cone.tiltX - damp * cone.velX) * dt;
      cone.velZ += (-omega * omega * cone.tiltZ - damp * cone.velZ) * dt;
      cone.tiltX += cone.velX * dt;
      cone.tiltZ += cone.velZ * dt;
      cone.root.rotation.x = cone.tiltX;
      cone.root.rotation.z = cone.tiltZ;
    }
    for (const chunk of this.chunks) {
      chunk.vy -= 980 * dt;
      chunk.mesh.position.x += chunk.vx * dt;
      chunk.mesh.position.y += chunk.vy * dt;
      chunk.mesh.position.z += chunk.vz * dt;
      chunk.mesh.rotation.x += chunk.wx * dt;
      chunk.mesh.rotation.y += chunk.wy * dt;
      chunk.mesh.rotation.z += chunk.wz * dt;
      if (chunk.mesh.position.y < 3.2) {
        chunk.mesh.position.y = 3.2;
        chunk.vy *= -0.18;
        chunk.vx *= 0.72;
        chunk.vz *= 0.72;
        chunk.wx *= 0.6;
        chunk.wz *= 0.6;
      }
    }
  }

  raiseBarrier(amount: number): void {
    if (!this.barrier) this.barrier = makeBarrier();
    if (!this.barrier.parent) this.crash.add(this.barrier);
    const t = Math.max(0, Math.min(1, amount));
    this.barrier.position.set(BARRIER_X, -48 + 48 * t, 0);
    this.barrier.visible = t > 0.02;
  }

  dropPotato(carX: number, carZ: number, yaw: number, amount: number): void {
    if (!this.potato) this.potato = makePotato();
    if (!this.potato.parent) this.crash.add(this.potato);
    const t = Math.max(0, Math.min(1, amount));
    const deckY = 27;
    this.potato.position.set(carX - Math.cos(yaw) * 2, deckY + (1 - t) * 42, carZ - Math.sin(yaw) * 2);
    this.potato.rotation.y = -yaw;
    this.potato.visible = true;
    this.potatoVisible = true;
  }

  launchPotato(fromX: number, fromY: number, fromZ: number): void {
    if (this.potatoLaunched) return;
    this.potatoLaunched = true;
    if (this.potato) this.potato.visible = false;
    this.potatoVisible = false;
    this.spawnChunks(fromX, fromY, fromZ);
  }

  potatoWorld(): { x: number; y: number; z: number } | null {
    if (!this.potato || !this.potatoVisible) return null;
    return { x: this.potato.position.x, y: this.potato.position.y, z: this.potato.position.z };
  }

  potatoHasLaunched(): boolean {
    return this.potatoLaunched;
  }

  leftoverCrashObjects(): number {
    let n = 0;
    this.crash.traverse((child) => {
      if (child !== this.crash && child.visible) n += 1;
    });
    return this.crash.visible ? n : 0;
  }

  clearCrash(): void {
    while (this.crash.children.length) {
      const child = this.crash.children[0];
      if (!child) break;
      this.crash.remove(child);
      disposeTree(child);
    }
    this.chunks.length = 0;
    this.barrier = null;
    this.potato = null;
    this.potatoVisible = false;
    this.potatoLaunched = false;
    this.crash.visible = false;
    this.root.visible = this.visible;
  }

  private spawnChunks(x: number, y: number, z: number): void {
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(5.2 + (i % 3) * 1.1, 0),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? PALETTE.starch : PALETTE.potato,
          roughness: 0.86,
          metalness: 0,
        }),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(Math.min(208, x + 16 + (i - 3) * 3.6), y + 6, z + ((i % 3) - 1) * 6.2);
      this.crash.add(mesh);
      this.chunks.push({
        mesh,
        vx: 22 + i * 4,
        vy: 48 + (i % 4) * 8,
        vz: (i - 3) * 10,
        wx: 4 + i,
        wy: 3 - i * 0.4,
        wz: 5 - i * 0.3,
      });
    }
  }

  private buildCones(): void {
    for (const at of [CONE_A, CONE_B]) {
      const root = makeCone();
      root.position.set(at.x, 0, at.z);
      this.cones.add(root);
      this.coneStates.push({ root, tiltX: 0, tiltZ: 0, velX: 0, velZ: 0 });
    }
  }

  private buildChalk(): void {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 180; i += 1) {
      const p = figureEightPoint((i / 180) * Math.PI * 2);
      points.push(new THREE.Vector3(p.x, 0.35, p.z));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(
      geometry,
      new THREE.LineDashedMaterial({
        color: PALETTE.accent,
        dashSize: 8,
        gapSize: 10,
        transparent: true,
        opacity: 0.22,
        linewidth: 1.5,
      }),
    );
    line.computeLineDistances();
    this.chalk.add(line);
  }
}

function makeCone(): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.Mesh(
    new THREE.ConeGeometry(CONE_BASE_RADIUS_MM, CONE_HEIGHT_MM, 28),
    new THREE.MeshStandardMaterial({
      color: PALETTE.birch,
      roughness: 0.72,
      metalness: 0,
    }),
  );
  wood.position.y = CONE_HEIGHT_MM / 2;
  wood.castShadow = true;
  wood.receiveShadow = true;
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(CONE_BASE_RADIUS_MM + 0.6, CONE_BASE_RADIUS_MM + 0.8, 2.4, 28),
    new THREE.MeshStandardMaterial({
      color: PALETTE.brassSatin,
      roughness: 0.35,
      metalness: 0.65,
    }),
  );
  collar.position.y = 1.2;
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(wood, collar);
  return group;
}

function makeBarrier(): THREE.Group {
  const group = new THREE.Group();
  const blockW = 28;
  const blockH = 16;
  const blockD = 18;
  const cols = 5;
  const rows = 4;
  const mortar = 1.4;
  const width = cols * blockW + (cols - 1) * mortar;
  const height = rows * blockH + (rows - 1) * mortar;
  const mortarMat = new THREE.MeshStandardMaterial({ color: PALETTE.mortar, roughness: 0.92, metalness: 0 });
  const blockMat = new THREE.MeshStandardMaterial({ color: PALETTE.concrete, roughness: 0.88, metalness: 0 });
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(blockD, blockH, blockW), blockMat);
      const z = -width / 2 + blockW / 2 + col * (blockW + mortar);
      const y = blockH / 2 + row * (blockH + mortar);
      block.position.set(0, y, z);
      block.castShadow = true;
      block.receiveShadow = true;
      group.add(block);
      if (col < cols - 1) {
        const joint = new THREE.Mesh(new THREE.BoxGeometry(blockD + 0.4, blockH, mortar), mortarMat);
        joint.position.set(0, y, z + blockW / 2 + mortar / 2);
        group.add(joint);
      }
    }
    if (row < rows - 1) {
      const joint = new THREE.Mesh(new THREE.BoxGeometry(blockD + 0.4, mortar, width), mortarMat);
      joint.position.set(0, blockH + row * (blockH + mortar) + mortar / 2, 0);
      group.add(joint);
    }
  }
  const target = makeTargetDecal();
  target.position.set(-blockD / 2 - 0.25, height * 0.55, 0);
  target.rotation.y = -Math.PI / 2;
  group.add(target);
  const sideTarget = makeTargetDecal();
  sideTarget.position.set(0, height * 0.55, width / 2 + 0.25);
  group.add(sideTarget);
  return group;
}

function makeTargetDecal(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillRect(128, 128, 128, 128);
    ctx.fillStyle = PALETTE.brass;
    ctx.fillRect(128, 0, 128, 128);
    ctx.fillRect(0, 128, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
}

function makePotato(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(11.2, 22, 16),
    new THREE.MeshStandardMaterial({ color: PALETTE.potato, roughness: 0.9, metalness: 0 }),
  );
  body.scale.set(1.28, 0.92, 1.02);
  body.castShadow = true;
  const pos = body.geometry.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 1 + 0.06 * Math.sin(x * 0.7 + z * 1.1) + 0.04 * Math.cos(y * 1.3);
      pos.setXYZ(i, x * n, y * n, z * n);
    }
    pos.needsUpdate = true;
    body.geometry.computeVertexNormals();
  }
  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(8.4, 0.55, 8, 24),
    new THREE.MeshStandardMaterial({ color: PALETTE.birch, roughness: 0.78, metalness: 0.04 }),
  );
  strap.rotation.x = Math.PI / 2;
  strap.scale.set(1.15, 1.15, 1);
  strap.position.y = -1.4;
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.6, 1.1),
    new THREE.MeshStandardMaterial({ color: PALETTE.brassSatin, roughness: 0.35, metalness: 0.65 }),
  );
  buckle.position.set(0, -1.2, 8.2);
  group.add(body, strap, buckle);
  return group;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if ('map' in mat && mat.map) mat.map.dispose();
        mat.dispose();
      }
    }
  });
}
