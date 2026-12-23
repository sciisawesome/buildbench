import * as THREE from 'three';
import { PALETTE } from './palette';

interface Mote {
  mesh: THREE.Mesh;
  life: number;
  max: number;
  vx: number;
  vy: number;
  vz: number;
}

const STEEL = [PALETTE.accent, PALETTE.sparkBlue];
const BRASS = [PALETTE.brassSatin, PALETTE.sparkGold];

export class DriveFx {
  readonly root = new THREE.Group();
  private readonly pool: Mote[] = [];
  private spark: 0 | 1 | 2 = 0;
  private dust = false;
  private emit = 0;

  constructor() {
    this.root.name = 'drive-fx';
  }

  setLive(spark: 0 | 1 | 2, dust: boolean): void {
    this.spark = spark;
    this.dust = dust;
  }

  step(dt: number, points: ReadonlyArray<{ x: number; y: number; z: number }>, back: { x: number; z: number }): void {
    const safe = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0.016;
    this.emit += safe;
    const burst = this.spark > 0 || this.dust;
    if (burst && this.emit > 0.014 && points.length) {
      this.emit = 0;
      for (const point of points) {
        if (this.spark > 0) {
          const palette = this.spark === 2 ? BRASS : STEEL;
          this.spawnStreak(point, palette, 0.26, back, 13.5);
          this.spawnStreak(point, palette, 0.22, back, 11.2);
          this.spawnStreak(point, palette, 0.18, back, 9.4);
          this.spawnStreak(point, palette, 0.16, back, 8.0);
        }
        if (this.dust) this.spawnDust(point, back);
      }
    }
    for (let i = this.pool.length - 1; i >= 0; i -= 1) {
      const mote = this.pool[i];
      if (!mote) continue;
      mote.life -= safe;
      mote.mesh.position.x += mote.vx * safe;
      mote.mesh.position.y += mote.vy * safe;
      mote.mesh.position.z += mote.vz * safe;
      mote.vy -= (mote.mesh.userData.dust ? 18 : 22) * safe;
      if (!mote.mesh.userData.dust) {
        mote.mesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(mote.vx, mote.vy, mote.vz).normalize(),
        );
      }
      const mat = mote.mesh.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = Math.max(0, mote.life / mote.max) * (mote.mesh.userData.dust ? 0.12 : 1);
      }
      if (mote.life <= 0) {
        this.root.remove(mote.mesh);
        mote.mesh.geometry.dispose();
        if (mat instanceof THREE.Material) mat.dispose();
        this.pool.splice(i, 1);
      }
    }
  }

  private spawnStreak(
    point: { x: number; y: number; z: number },
    colors: readonly string[],
    life: number,
    back: { x: number; z: number },
    length: number,
  ): void {
    if (this.pool.length > 120) return;
    const color = colors[Math.floor(Math.random() * colors.length)] ?? colors[0] ?? PALETTE.accent;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(length, 1.15, 1.15),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false }),
    );
    mesh.userData.dust = false;
    const side = (Math.random() - 0.5) * 10;
    const vx = -back.x * (64 + Math.random() * 22) + -back.z * side;
    const vz = -back.z * (64 + Math.random() * 22) + back.x * side;
    const vy = 4 + Math.random() * 5;
    mesh.position.set(point.x, point.y + 0.35, point.z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(vx, vy, vz).normalize());
    this.pool.push({ mesh, life, max: life, vx, vy, vz });
    this.root.add(mesh);
  }

  private spawnDust(point: { x: number; y: number; z: number }, back: { x: number; z: number }): void {
    if (this.pool.length > 120) return;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 5, 4),
      new THREE.MeshBasicMaterial({ color: PALETTE.curb, transparent: true, opacity: 0.12, depthWrite: false }),
    );
    mesh.userData.dust = true;
    mesh.position.set(point.x, point.y + 0.4, point.z);
    this.pool.push({
      mesh,
      life: 0.22,
      max: 0.22,
      vx: -back.x * 10 + (Math.random() - 0.5) * 6,
      vy: 3 + Math.random() * 3,
      vz: -back.z * 10 + (Math.random() - 0.5) * 6,
    });
    this.root.add(mesh);
  }
}
