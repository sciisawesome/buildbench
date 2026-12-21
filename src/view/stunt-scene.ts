import * as THREE from 'three';
import {
  CHASM_END,
  CHASM_START,
  FAN_X,
  FAN_Z,
  PAD_LENGTH,
  PAD_X,
  POTATO_X,
  RAMP_LENGTH,
  RAMP_X,
  potatoRack,
  type StuntPotato,
} from '../engine/stunt';
import { PALETTE } from './palette';

export class StuntScene {
  readonly root = new THREE.Group();
  readonly potatoes = new THREE.Group();
  readonly debris = new THREE.Group();
  private readonly fanBlades = new THREE.Group();
  private readonly ribbons: THREE.Mesh[] = [];
  visible = false;

  constructor() {
    this.root.name = 'stunt-gauntlet';
    this.potatoes.name = 'stunt-potatoes';
    this.debris.name = 'stunt-debris';
    this.root.add(this.potatoes, this.debris);
    this.buildDesk();
    this.buildFan();
    this.buildRamp();
    this.buildChasm();
    this.buildPad();
    this.root.visible = false;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.root.visible = on;
  }

  resetPotatoes(): void {
    this.clearGroup(this.potatoes);
    for (const potato of potatoRack()) {
      this.potatoes.add(makePotato(potato.x, potato.y, potato.z, false));
    }
  }

  syncPotatoes(list: readonly StuntPotato[]): void {
    while (this.potatoes.children.length < list.length) {
      this.potatoes.add(makePotato(0, 11, 0, false));
    }
    list.forEach((potato, index) => {
      const mesh = this.potatoes.children[index];
      if (!mesh) return;
      mesh.position.set(potato.x, potato.y, potato.z);
      mesh.rotation.x = potato.wx;
      mesh.rotation.z = potato.wz;
    });
  }

  step(dt: number, now: number): void {
    this.fanBlades.rotation.x += dt * 14;
    this.ribbons.forEach((ribbon, index) => {
      ribbon.position.z = -18 + ((now / 18 + index * 16) % 70);
      const mat = ribbon.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = 0.18 + 0.08 * Math.sin(now / 180 + index);
      }
    });
  }

  leftoverCount(): number {
    return this.debris.children.length;
  }

  clearDebris(): void {
    this.clearGroup(this.debris);
  }

  addDebris(object: THREE.Object3D): void {
    this.debris.add(object);
  }

  private buildDesk(): void {
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(1180, 160),
      new THREE.MeshStandardMaterial({ color: PALETTE.tableLight, roughness: 0.94, metalness: 0 }),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(520, 0.04, 0);
    lane.receiveShadow = true;
    this.root.add(lane);
  }

  private buildFan(): void {
    const fan = new THREE.Group();
    fan.position.set(FAN_X, 0, FAN_Z);
    const brass = new THREE.MeshStandardMaterial({
      color: PALETTE.brassSatin,
      metalness: 0.65,
      roughness: 0.35,
    });
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 28, 16), brass);
    stand.position.y = 14;
    const cage = new THREE.Mesh(new THREE.TorusGeometry(16, 1.3, 10, 28), brass);
    cage.position.set(0, 34, 0);
    cage.rotation.y = Math.PI / 2;
    for (let i = 0; i < 4; i += 1) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.2, 13, 4.2), brass);
      blade.position.y = 6.4;
      const arm = new THREE.Group();
      arm.rotation.x = (i * Math.PI) / 2;
      arm.add(blade);
      this.fanBlades.add(arm);
    }
    this.fanBlades.position.set(0, 34, 0);
    fan.add(stand, cage, this.fanBlades);
    this.root.add(fan);
    for (let i = 0; i < 5; i += 1) {
      const ribbon = new THREE.Mesh(
        new THREE.PlaneGeometry(54, 2.2),
        new THREE.MeshBasicMaterial({
          color: PALETTE.accent,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ribbon.position.set(FAN_X + 28, 28 + i * 3, -10 + i * 8);
      ribbon.rotation.y = Math.PI / 2;
      this.ribbons.push(ribbon);
      this.root.add(ribbon);
    }
  }

  private buildRamp(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = PALETTE.birch;
      ctx.fillRect(0, 0, 512, 64);
      ctx.fillStyle = PALETTE.ink;
      for (let i = 0; i <= 40; i += 1) {
        const x = 8 + i * 12;
        ctx.fillRect(x, i % 5 === 0 ? 8 : 18, 1.4, i % 5 === 0 ? 28 : 16);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(RAMP_LENGTH, 3.2, 46),
      new THREE.MeshStandardMaterial({ map: texture, color: PALETTE.birch, roughness: 0.72, metalness: 0 }),
    );
    ramp.position.set(RAMP_X + RAMP_LENGTH / 2, 8, 0);
    ramp.rotation.z = (-15 * Math.PI) / 180;
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    this.root.add(ramp);
  }

  private buildChasm(): void {
    const gap = new THREE.Mesh(
      new THREE.PlaneGeometry(CHASM_END - CHASM_START, 170),
      new THREE.MeshStandardMaterial({ color: PALETTE.tableShade, roughness: 1, metalness: 0 }),
    );
    gap.rotation.x = -Math.PI / 2;
    gap.position.set((CHASM_START + CHASM_END) / 2, -18, 0);
    this.root.add(gap);
  }

  private buildPad(): void {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(PAD_LENGTH, 2.2, 92),
      new THREE.MeshStandardMaterial({ color: PALETTE.tableLight, roughness: 0.9, metalness: 0 }),
    );
    pad.position.set(PAD_X + PAD_LENGTH / 2, 1.1, 0);
    pad.receiveShadow = true;
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.4, 70),
      new THREE.MeshStandardMaterial({ color: PALETTE.accent, roughness: 0.5, metalness: 0 }),
    );
    line.position.set(PAD_X + 18, 2.4, 0);
    this.root.add(pad, line);
    void POTATO_X;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length) {
      const child = group.children[0];
      if (!child) break;
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose();
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) mat.dispose();
        }
      });
    }
  }
}

export function makePotato(x: number, y: number, z: number, helmet = false): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(7.2, 16, 12),
    new THREE.MeshStandardMaterial({ color: PALETTE.potato, roughness: 0.78, metalness: 0 }),
  );
  body.scale.set(1.15, 1.35, 0.95);
  body.castShadow = true;
  group.add(body);
  if (helmet) {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(6.4, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.7),
      new THREE.MeshStandardMaterial({ color: PALETTE.brassSatin, metalness: 0.65, roughness: 0.35 }),
    );
    helm.position.y = 4.2;
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(6.6, 6.6, 0.7, 18),
      new THREE.MeshStandardMaterial({ color: PALETTE.brassSatin, metalness: 0.65, roughness: 0.35 }),
    );
    brim.rotation.z = Math.PI / 2;
    brim.position.set(2.4, 3.4, 0);
    brim.scale.set(1, 0.42, 1);
    group.add(helm, brim);
  }
  group.position.set(x, y, z);
  return group;
}

export function makeEngineer(): THREE.Group {
  const group = makePotato(0, 0, 0, false);
  const clip = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 7.2, 0.5),
    new THREE.MeshStandardMaterial({ color: PALETTE.clipboard, roughness: 0.7, metalness: 0 }),
  );
  clip.position.set(6.2, 1.4, 3.4);
  group.add(clip);
  return group;
}
