import * as THREE from 'three';
import { GIANT_HEIGHT, GIANT_RADIUS, ROAD_EGGS, SHELL_BURSTS_AT } from '../engine/run';
import { roadPoint } from '../engine/road';
import { threeRotationYFromYaw } from '../engine/drive-heading';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { PALETTE } from './palette';

const GRAVITY = 900;
const EGG_HEIGHT = 46;
const EGG_RADIUS = 17;
/** Pieces of the giant shell, not counting the cap that stays on. */
const PIECES = 22;
/** Everything above this share of the height is the cap. */
const CAP_FROM = 0.74;
/** Seconds after the burst when even the highest pieces start to go. */
const PIECES_LAST = 0.75;
const GUY_HEIGHT = 268;
const DROP_FROM = 1100;
export const DROP_SECONDS = 0.5;

interface Hit {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  since: number;
}

interface Shard {
  mesh: THREE.Mesh;
  out: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
}

/** The eggs on the road, and the giant one at the end that is not an egg. */
export class EggScene {
  readonly root = new THREE.Group();
  private readonly eggs: THREE.Mesh[] = [];
  private readonly giant = new THREE.Group();
  private readonly shell = new THREE.Group();
  private readonly shards: Shard[] = [];
  private readonly cap: THREE.Mesh;
  private readonly guy = makeGuy();
  private hits: Hit[] = [];
  private shownFor = -1;
  private smashed = 0;
  /** Seconds since the giant egg was dropped, or -1 while there is none. */
  private dropped = -1;
  private ground = 0;

  constructor() {
    this.root.name = 'eggs';
    this.root.visible = false;
    // The giant one stays white, so nobody sees who is inside coming.
    const shell = clay(PALETTE.clayCream);
    shell.side = THREE.DoubleSide;
    const gold = new THREE.MeshStandardMaterial({ color: PALETTE.clayBody, roughness: 0.26, metalness: 0.4 });
    const small = eggGeometry(EGG_RADIUS, EGG_HEIGHT, 4);
    ROAD_EGGS.forEach((_egg, index) => {
      const mesh = shadowed(new THREE.Mesh(small, gold));
      mesh.name = `egg-${index}`;
      this.eggs.push(mesh);
      this.root.add(mesh);
      this.stand(index, 1);
    });

    const whole = eggGeometry(GIANT_RADIUS, GIANT_HEIGHT, 22);
    const pieces = shatter(whole);
    this.cap = shadowed(new THREE.Mesh(pieces.cap, shell));
    this.shell.add(this.cap);
    for (const geometry of pieces.shards) {
      geometry.computeBoundingBox();
      const middle = geometry.boundingBox!.getCenter(new THREE.Vector3());
      geometry.translate(-middle.x, -middle.y, -middle.z);
      const mesh = shadowed(new THREE.Mesh(geometry, shell));
      mesh.userData.home = middle;
      this.shell.add(mesh);
      const out = new THREE.Vector3(middle.x, (middle.y - GIANT_HEIGHT * 0.4) * 0.6, middle.z).normalize();
      this.shards.push({ mesh, out, velocity: new THREE.Vector3(), spin: new THREE.Vector3() });
    }
    this.giant.add(this.shell, this.guy.root);
    this.root.add(this.giant);
    this.reset();
  }

  /** Puts every egg back. They pop up one after another the next time the road shows. */
  reset(): void {
    this.hits = [];
    this.shownFor = -1;
    this.smashed = 0;
    this.dropped = -1;
    this.giant.visible = false;
    this.giant.scale.set(1, 1, 1);
    this.eggs.forEach((_egg, index) => this.stand(index, 0.001));
    this.guy.root.visible = false;
    this.guy.root.rotation.z = 0;
    this.guy.root.scale.set(1, 1, 1);
    this.shell.rotation.set(0, 0, 0);
    this.cap.position.set(0, 0, 0);
    this.cap.rotation.set(0, 0, 0);
    this.shards.forEach(({ mesh, velocity, spin }, i) => {
      mesh.position.copy(mesh.userData.home as THREE.Vector3);
      mesh.rotation.set(0, 0, 0);
      mesh.scale.setScalar(1);
      mesh.visible = true;
      velocity.set(0, 0, 0);
      spin.set(noise(i, 1) * 7, noise(i, 2) * 5, noise(i, 3) * 7);
    });
  }

  /** Drops the giant egg onto the road. The small ones have done their job and go. */
  bringGiant(s: number): void {
    const road = roadPoint(s);
    this.ground = road.height;
    this.giant.position.set(road.x, road.height + DROP_FROM, road.z);
    // Local +x faces the car that is coming.
    this.giant.rotation.y = threeRotationYFromYaw(Math.atan2(-road.tz, -road.tx));
    this.giant.visible = true;
    this.dropped = 0;
  }

  /** An egg that was hit stands in its place again. */
  standAgain(index: number): void {
    const mesh = this.eggs[index];
    this.hits = this.hits.filter((hit) => hit.mesh !== mesh);
    this.stand(index, 1);
  }

  place(index: number): { x: number; z: number } {
    const { x, z } = this.eggs[index]!.position;
    return { x, z };
  }

  /** Knocks an egg off the road, the way the car was going. */
  knock(index: number, vx: number, vz: number, side: number): void {
    const mesh = this.eggs[index];
    if (!mesh) return;
    const along = Math.hypot(vx, vz) || 1;
    const turn = Math.max(-1, Math.min(1, side / 30)) || 0.4;
    this.hits.push({
      mesh,
      velocity: new THREE.Vector3(vx * 1.12 - (vz / along) * turn * 120, 330 + noise(index, 4) * 60, vz * 1.12 + (vx / along) * turn * 120),
      spin: new THREE.Vector3((vz / along) * 13, noise(index, 5) * 6, (-vx / along) * 13),
      since: 0,
    });
  }

  step(dt: number, on: boolean, still: boolean): void {
    this.root.visible = on;
    if (!on) return;
    this.shownFor = this.shownFor < 0 ? 0 : this.shownFor + dt;
    if (this.dropped >= 0) {
      this.dropped += dt;
      const fall = still ? 0 : Math.max(0, DROP_FROM * (1 - (this.dropped / DROP_SECONDS) ** 2));
      const since = this.dropped - DROP_SECONDS;
      const squash = still || since < 0 ? 0 : Math.sin(since * 22) * Math.exp(-6 * since) * 0.12;
      this.giant.position.y = this.ground + fall;
      this.giant.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
    }
    this.eggs.forEach((mesh, index) => {
      if (this.hits.some((hit) => hit.mesh === mesh)) return;
      if (this.dropped >= 0) {
        this.stand(index, still ? 0.001 : Math.max(0.001, 1 - this.dropped / 0.25));
        return;
      }
      const t = still ? 1 : Math.min(1, Math.max(0, (this.shownFor - index * 0.06) / 0.35));
      this.stand(index, Math.max(0.001, t * (1 + 0.5 * Math.sin(t * Math.PI))));
    });
    for (const hit of this.hits) {
      hit.since += dt;
      hit.velocity.y -= GRAVITY * dt;
      hit.mesh.position.addScaledVector(hit.velocity, dt);
      hit.mesh.rotation.x += hit.spin.x * dt;
      hit.mesh.rotation.y += hit.spin.y * dt;
      hit.mesh.rotation.z += hit.spin.z * dt;
      hit.mesh.scale.setScalar(Math.max(0.001, Math.min(1, (1.7 - hit.since) / 0.3)));
      hit.mesh.visible = hit.since < 1.7;
    }
  }

  /** `t` is the seconds since the car ran into the giant egg. */
  smash(t: number, still: boolean): void {
    const dt = Math.max(0, Math.min(0.05, t - this.smashed));
    this.smashed = t;
    if (t < SHELL_BURSTS_AT) {
      // Two cracks: the pieces let go of each other a little more each time, and the whole egg rocks.
      const cracked = t < 0.42 ? 2.2 : 5;
      const since = t < 0.42 ? t : t - 0.42;
      const rock = still ? 0 : Math.sin(since * 34) * Math.exp(-7 * since) * 0.05;
      this.shell.rotation.z = rock;
      for (const { mesh, out } of this.shards) {
        mesh.position.copy(mesh.userData.home as THREE.Vector3).addScaledVector(out, cracked);
      }
      return;
    }
    this.shell.rotation.z = 0;
    const loose = t - SHELL_BURSTS_AT;
    this.guy.root.visible = true;
    this.shards.forEach(({ mesh, out, velocity, spin }, i) => {
      if (still) {
        mesh.visible = false;
        return;
      }
      if (velocity.lengthSq() === 0) velocity.copy(out).multiplyScalar(250 + noise(i, 6) * 70).setY(230 + out.y * 170 + noise(i, 7) * 60);
      velocity.y -= GRAVITY * dt;
      mesh.position.addScaledVector(velocity, dt);
      mesh.rotation.x += spin.x * dt;
      mesh.rotation.y += spin.y * dt;
      mesh.rotation.z += spin.z * dt;
      // A piece shrinks away as it comes down, so nothing is left lying around.
      if (velocity.y < 0 && (mesh.position.y < 45 || loose > PIECES_LAST)) mesh.scale.multiplyScalar(Math.exp(-14 * dt));
      mesh.visible = mesh.scale.x > 0.04;
    });
    // The cap drops onto his head and stays there like a hat.
    const top = GUY_HEIGHT - GIANT_HEIGHT * CAP_FROM - 30;
    const drop = still ? top : Math.max(top, -(GRAVITY * loose * loose) / 2);
    const landed = Math.sqrt((-2 * top) / GRAVITY);
    const wobble = loose > landed && !still ? Math.sin((loose - landed) * 15) * Math.exp(-4 * (loose - landed)) : 0;
    this.cap.position.set(0, drop, 0);
    this.cap.rotation.set(0.1 + wobble * 0.12, 0, 0);
    this.cap.position.z = -4;
    const pop = still ? 0 : Math.sin(loose * 17) * Math.exp(-5 * loose) * 0.12;
    this.guy.root.scale.set(1 - pop * 0.6, 1 + pop, 1 - pop * 0.6);
    // Then he looks down at the car.
    const look = ease((loose - 0.95) / 0.5);
    this.guy.root.rotation.z = -0.13 * look;
    this.cap.rotation.z = -0.13 * look;
    const blink = loose % 2.6;
    this.guy.shut(loose > 1.6 && blink < 0.22 ? Math.sin((blink / 0.22) * Math.PI) : 0);
  }

  private stand(index: number, scale: number): void {
    const egg = ROAD_EGGS[index]!;
    const mesh = this.eggs[index]!;
    const road = roadPoint(egg.s);
    mesh.position.set(road.x + road.nx * egg.lateral, road.height, road.z + road.nz * egg.lateral);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.setScalar(scale);
    mesh.visible = scale > 0.01;
  }
}

/** The same number every time, so the pieces look thrown at random but never differ between runs. */
function noise(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function clay(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: CLAY_ROUGHNESS, metalness: 0 });
}

function shadowed(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** An egg standing on its wide end at 0. Its triangles share no corners, so it can be broken up. */
function eggGeometry(radius: number, height: number, detail: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const at = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 1) {
    p.fromBufferAttribute(at, i).normalize();
    const wide = 1 - 0.17 * p.y;
    at.setXYZ(i, p.x * radius * wide, ((p.y + 1) * height) / 2, p.z * radius * wide);
    // The slope of the surface, so every triangle is lit as part of one smooth egg.
    const side = Math.hypot(p.x, p.z);
    n.set(p.x / radius, (p.y / wide + (0.17 * side * side) / (wide * wide)) * (2 / height) * wide, p.z / radius).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** Sorts the shell's triangles by the nearest of a few points, which breaks it along jagged lines. */
function shatter(whole: THREE.BufferGeometry): { cap: THREE.BufferGeometry; shards: THREE.BufferGeometry[] } {
  const at = whole.getAttribute('position') as THREE.BufferAttribute;
  const normals = whole.getAttribute('normal') as THREE.BufferAttribute;
  const seeds = Array.from({ length: PIECES }, (_, i) => {
    // Evenly spread around the egg, then nudged.
    const angle = i * 2.39996 + noise(i, 8) * 0.35;
    return new THREE.Vector3(Math.cos(angle) * GIANT_RADIUS, GIANT_HEIGHT * CAP_FROM * ((i + 0.5) / PIECES) + noise(i, 9) * 12, Math.sin(angle) * GIANT_RADIUS);
  });
  const parts = Array.from({ length: PIECES + 1 }, () => ({ at: [] as number[], normals: [] as number[] }));
  const middle = new THREE.Vector3();
  const corner = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    middle.set(0, 0, 0);
    for (let k = 0; k < 3; k += 1) middle.add(corner.fromBufferAttribute(at, i + k));
    middle.divideScalar(3);
    const angle = Math.atan2(middle.z, middle.x);
    const brim = GIANT_HEIGHT * CAP_FROM + Math.abs(((angle * 7) / Math.PI + 14) % 2 - 1) * 26 - 13;
    let nearest = PIECES;
    if (middle.y < brim) {
      let best = Number.POSITIVE_INFINITY;
      seeds.forEach((seed, index) => {
        const far = seed.distanceToSquared(middle);
        if (far < best) {
          best = far;
          nearest = index;
        }
      });
    }
    const part = parts[nearest]!;
    for (let k = 0; k < 3; k += 1) {
      part.at.push(at.getX(i + k), at.getY(i + k), at.getZ(i + k));
      part.normals.push(normals.getX(i + k), normals.getY(i + k), normals.getZ(i + k));
    }
  }
  const build = (part: { at: number[]; normals: number[] }) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.at, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3));
    return geometry;
  };
  const cap = build(parts.pop()!);
  return { cap, shards: parts.filter((part) => part.at.length > 0).map(build) };
}

/** How far the lid line sits above the middle of the eye. */
const LID = 1.5;

/** The one from the logo: egg-shaped, hands on hips, not impressed. Faces +x. */
function makeGuy(): { root: THREE.Group; shut: (amount: number) => void } {
  const root = new THREE.Group();
  root.name = 'not-an-egg';
  const skin = clay(PALETTE.clayBody);
  const ink = new THREE.MeshStandardMaterial({ color: PALETTE.ink, roughness: 0.35, metalness: 0 });
  const legs = 26;
  const radius = 98;
  const height = GUY_HEIGHT - legs;
  const body = shadowed(new THREE.Mesh(eggGeometry(radius, height, 14), skin));
  body.position.y = legs;
  root.add(body);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = shadowed(new THREE.Mesh(geometry, material));
    root.add(mesh);
    return mesh;
  };
  /** Distance from the middle to the skin at a height, straight ahead. */
  const skinAt = (y: number) => {
    const up = ((y - legs) / height) * 2 - 1;
    return radius * (1 - 0.17 * up) * Math.sqrt(1 - up * up);
  };
  const eyeY = legs + height * 0.6;
  const balls: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const angle = side * 0.3;
    const reach = skinAt(eyeY) - 3;
    const eye = new THREE.Group();
    eye.position.set(Math.cos(angle) * reach, eyeY, Math.sin(angle) * reach);
    eye.rotation.y = -angle;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(12, 28, 20), ink);
    ball.scale.set(0.5, 0.8, 1.15);
    const lid = new THREE.Group();
    lid.position.y = LID;
    const half = new THREE.Mesh(new THREE.SphereGeometry(13.4, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    half.scale.set(0.62, 0.95, 1.16);
    const line = new THREE.Mesh(new THREE.CapsuleGeometry(1.7, 27, 6, 12), ink);
    line.rotation.x = Math.PI / 2;
    line.position.x = 7;
    lid.add(half, line);
    eye.add(ball, lid);
    balls.push(ball);
    root.add(eye);

    const arm = add(new THREE.TorusGeometry(31, 8.5, 16, 32, Math.PI), skin);
    arm.position.set(4, legs + height * 0.36, side * (skinAt(legs + height * 0.36) - 3));
    arm.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    arm.rotation.z = side > 0 ? -Math.PI / 2 : -Math.PI / 2;
    const leg = add(new THREE.CylinderGeometry(4.5, 4.5, legs + 8, 14), clay(PALETTE.clayCream));
    leg.position.set(0, legs / 2 + 2, side * 32);
    const shoe = add(new THREE.SphereGeometry(13, 24, 16), clay(PALETTE.clayCream));
    shoe.scale.set(1.35, 0.62, 1);
    shoe.position.set(6, 7, side * 32);
  }
  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(2, 15, 6, 12), ink);
  mouth.rotation.x = Math.PI / 2;
  const mouthY = legs + height * 0.5;
  mouth.position.set(skinAt(mouthY) + 0.5, mouthY, 0);
  root.add(mouth);
  return {
    root,
    shut: (amount) => {
      // The eye closes up to the line of the lid. The lid stays put, or the top of the eye would show over it.
      for (const ball of balls) {
        ball.scale.y = Math.max(0.02, 0.8 * (1 - amount));
        ball.position.y = LID * amount;
      }
    },
  };
}
