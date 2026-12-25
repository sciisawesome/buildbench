import * as THREE from 'three';
import type { OddThing } from '../engine/build-steps';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { PALETTE } from './palette';

const FLY = 0.26;
/** The wrong part sits there for a moment before the car shakes it off. */
const LET_GO = 0.78;
const END = 1.6;
const GRAVITY = 1000;

interface Copy {
  root: THREE.Object3D;
  from: THREE.Vector3;
  spot: THREE.Vector3;
  kick: THREE.Vector3;
  spin: THREE.Vector3;
  half: number;
}

/** A wrong card tried on the car: it flies over, sits where it doesn't belong, and gets shaken off. */
export class Tryout {
  readonly root = new THREE.Group();
  private copies: Copy[] = [];
  private started = 0;
  /** For people who asked for less motion: the part just appears for a moment. */
  private still = false;

  get active(): boolean {
    return this.copies.length > 0;
  }

  start(make: () => THREE.Object3D, spots: readonly THREE.Vector3[], from: THREE.Vector3, now: number, still = false): void {
    this.stop();
    this.still = still;
    this.started = now;
    spots.forEach((spot, i) => {
      const root = new THREE.Group();
      const thing = make();
      const box = new THREE.Box3().setFromObject(thing, true);
      thing.position.sub(box.getCenter(new THREE.Vector3()));
      root.add(thing);
      const height = box.getSize(new THREE.Vector3()).y;
      const out = new THREE.Vector3(spot.x, 0, spot.z);
      // A part in the middle of the car jumps off toward the viewer.
      if (out.length() < 20) out.set(from.x * 0.4, 0, from.z);
      out.normalize();
      this.copies.push({
        root,
        from: from.clone(),
        // Tall things stand on the car instead of poking through it.
        spot: spot.clone().setY(spot.y + Math.max(0, height / 2 - 18)),
        kick: new THREE.Vector3(out.x * 125, 200 + i * 20, out.z * 125),
        spin: new THREE.Vector3(out.z * (7 + i), 1.5, -out.x * (7 + i)),
        half: height / 2,
      });
      this.root.add(root);
    });
    this.step(now);
  }

  stop(): void {
    this.root.clear();
    this.copies = [];
  }

  /** Moves the parts, and returns how far the car leans while it shakes them off, in radians. */
  step(now: number): number {
    if (!this.active) return 0;
    const t = (now - this.started) / 1000;
    if (t >= END) {
      this.stop();
      return 0;
    }
    if (this.still) {
      for (const { root, spot } of this.copies) root.position.copy(spot);
      if (t > LET_GO) this.stop();
      return 0;
    }
    for (const copy of this.copies) {
      const { root, from, spot, kick, spin, half } = copy;
      if (t < FLY) {
        const u = t / FLY;
        root.position.lerpVectors(from, spot, u);
        root.position.y += Math.sin(u * Math.PI) * 40;
        root.rotation.set(0, (1 - u) * 2, 0);
        root.scale.setScalar(0.5 + u * 0.5);
        continue;
      }
      if (t < LET_GO) {
        // Lands with a squash and wobbles, like something that was never meant to be there.
        const u = t - FLY;
        const fade = Math.exp(-5 * u);
        const squash = Math.cos(u * 26) * 0.3 * fade;
        root.position.copy(spot);
        root.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
        root.rotation.set(Math.sin(u * 22) * 0.16, 0, Math.cos(u * 19) * 0.13);
        continue;
      }
      const u = t - LET_GO;
      root.position.copy(spot).addScaledVector(kick, u);
      root.position.y = bounce(spot.y, kick.y, half, u);
      root.rotation.set(spin.x * u, spin.y * u, spin.z * u);
      root.scale.setScalar(Math.min(1, Math.max(0.001, (END - t) / 0.18)));
    }
    if (t < FLY || t > LET_GO + 0.3) return 0;
    const shake = t < LET_GO - 0.16 ? 0.02 * Math.exp(-8 * (t - FLY)) : 0.07 * Math.sin((t - LET_GO + 0.16) * Math.PI / 0.46);
    return Math.sin(t * 60) * shake;
  }
}

/** Height after `u` seconds of flight, with bounces off the floor. */
function bounce(from: number, up: number, floor: number, u: number): number {
  const land = (up + Math.sqrt(up * up + 2 * GRAVITY * Math.max(0, from - floor))) / GRAVITY;
  if (u < land) return from + up * u - (GRAVITY * u * u) / 2;
  const speed = up * 0.55;
  const hop = (2 * speed) / GRAVITY;
  const v = (u - land) % hop;
  return u - land > hop ? floor : floor + speed * v - (GRAVITY * v * v) / 2;
}

/** The things in the tray that are not car parts. */
export function makeOddThing(kind: OddThing): THREE.Object3D {
  const clay = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: CLAY_ROUGHNESS, metalness: 0 });
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    const mesh = new THREE.Mesh(geometry, clay(color));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (kind === 'potato') {
    const body = add(new THREE.SphereGeometry(15, 40, 28), PALETTE.clayBody);
    body.scale.set(0.86, 1.18, 0.82);
    for (const side of [-1, 1]) {
      const eye = add(new THREE.SphereGeometry(1.3, 14, 10), PALETTE.ink);
      // Faces the corner that both the tray pictures and the bench are seen from.
      const angle = 0.84 + side * 0.3;
      eye.position.set(Math.cos(angle) * 12.4, 5, Math.sin(angle) * 11.9);
    }
    return group;
  }
  const stick = add(new THREE.CylinderGeometry(1.7, 1.7, 78, 16), PALETTE.clayWood);
  stick.position.y = 24;
  const band = add(new THREE.CylinderGeometry(4.4, 5, 6, 24), PALETTE.clayBody);
  band.position.y = -17;
  const bristles = add(new THREE.CylinderGeometry(5, 12, 26, 28), PALETTE.clayTeal);
  bristles.position.y = -33;
  group.rotation.z = -0.7;
  return group;
}
