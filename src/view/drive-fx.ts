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

const STEEL = [PALETTE.accent, PALETTE.accent, PALETTE.sparkBlue];
const BRASS = [PALETTE.brassSatin, PALETTE.brassSatin, PALETTE.sparkGold];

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
    if (burst && this.emit > 0.018 && points.length) {
      this.emit = 0;
      for (const point of points) {
        if (this.spark > 0) {
          const palette = this.spark === 2 ? BRASS : STEEL;
          this.spawn(point, palette, 0.32, back, 4.8);
          this.spawn(point, palette, 0.26, back, 4.0);
          this.spawn(point, palette, 0.22, back, 3.4);
        }
        if (this.dust) this.spawn(point, [PALETTE.curb], 0.28, back, 1.7, true);
      }
    }
    for (let i = this.pool.length - 1; i >= 0; i -= 1) {
      const mote = this.pool[i];
      if (!mote) continue;
      mote.life -= safe;
      mote.mesh.position.x += mote.vx * safe;
      mote.mesh.position.y += mote.vy * safe;
      mote.mesh.position.z += mote.vz * safe;
      mote.vy -= (mote.mesh.userData.dust ? 28 : 70) * safe;
      const mat = mote.mesh.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = Math.max(0, mote.life / mote.max) * (mote.mesh.userData.dust ? 0.14 : 1);
      }
      if (mote.life <= 0) {
        this.root.remove(mote.mesh);
        mote.mesh.geometry.dispose();
        if (mat instanceof THREE.Material) mat.dispose();
        this.pool.splice(i, 1);
      }
    }
  }

  private spawn(
    point: { x: number; y: number; z: number },
    colors: readonly string[],
    life: number,
    back: { x: number; z: number },
    size: number,
    dust = false,
  ): void {
    if (this.pool.length > 96) return;
    const color = colors[Math.floor(Math.random() * colors.length)] ?? colors[0] ?? PALETTE.curb;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(size, dust ? 6 : 8, dust ? 5 : 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dust ? 0.14 : 1, depthWrite: false }),
    );
    mesh.userData.dust = dust;
    mesh.position.set(point.x, point.y + (dust ? 1.1 : 16), point.z);
    const side = Math.random() > 0.5 ? 1 : -1;
    this.pool.push({
      mesh,
      life,
      max: life,
      vx: -back.x * (dust ? 10 : 14) + side * (dust ? 4 : 10),
      vy: dust ? 6 + Math.random() * 5 : 26 + Math.random() * 12,
      vz: -back.z * (dust ? 10 : 14) + (Math.random() - 0.5) * 10,
    });
    this.root.add(mesh);
  }
}
