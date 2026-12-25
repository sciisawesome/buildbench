import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { easeInOut, prefersReducedMotion } from '../engine/handover';
import { roadPoint } from '../engine/road';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { contactShadow } from './studio';

/** The crew's models are about one unit tall. The car is built in millimetres. */
const SCALE = 64;
/** Where Tater flies, seen from the car: up the road and off to the left, clear of the view ahead. */
const AHEAD = 104;
const ASIDE = -78;
const LOOP_SECONDS = 1.15;
/** Height of Tater's middle above the ground. */
const MIDDLE = 46;
const SHADOW = [70, 44] as const;

/** Tater on the paint broom. Sweeps the road into place during the drive-off, then flies along with the car. */
export class Tater {
  readonly root = new THREE.Group();
  private readonly flight = new THREE.Group();
  private readonly shadow = contactShadow(...SHADOW);
  private readonly calm = prefersReducedMotion();
  private mixer: THREE.AnimationMixer | null = null;
  private waist: THREE.Group | null = null;
  private ahead = AHEAD;
  private aside = ASIDE;
  private lift = 0;
  private pitch = 0;
  private look = 0;
  private loop = 1;
  private clock = 0;

  constructor() {
    this.root.name = 'tater';
    this.root.visible = false;
    this.root.add(this.flight, this.shadow);
  }

  /** The drive works without Tater, so a failed download only leaves the broom out. */
  async load(url: string): Promise<void> {
    try {
      const gltf = await new GLTFLoader().loadAsync(url);
      const model = gltf.scene;
      model.scale.setScalar(SCALE);
      model.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material as THREE.MeshStandardMaterial;
        mesh.castShadow = !material.transparent;
        mesh.receiveShadow = true;
        if (material.name === 'Skin and cloth') material.roughness = CLAY_ROUGHNESS;
      });
      const upper = model.getObjectByName('Tater_Upper');
      if (upper?.parent) {
        this.waist = new THREE.Group();
        upper.parent.add(this.waist);
        this.waist.add(upper);
      }
      this.flight.add(model);
      const idle = gltf.animations[0];
      if (idle && !this.calm) {
        this.mixer = new THREE.AnimationMixer(model);
        this.mixer.clipAction(idle).play();
      }
    } catch {
      this.root.visible = false;
    }
  }

  hide(): void {
    this.root.visible = false;
    this.loop = 1;
  }

  /** A full loop on the broom, for a finished lap. */
  celebrate(): void {
    if (!this.calm) this.loop = 0;
  }

  /**
   * Swoops in over the car and races up the middle, then drops back to one side. `t` runs from 0 to 1.
   * Returns how far ahead of the car the road is painted.
   */
  paintRoad(t: number, carS: number, dt: number): number {
    const out = easeInOut(t / 0.6);
    const back = easeInOut((t - 0.55) / 0.45);
    this.ahead = -230 + 560 * out + (AHEAD - 330) * back;
    this.aside = ASIDE * back;
    // High over the car, then down to the road ahead of it.
    this.lift = 78 * Math.max(0, 1 - Math.abs(this.ahead) / 150) ** 0.7 * (1 - back);
    this.place(carS, dt, 0.16 * (1 - back), -0.2);
    return this.ahead;
  }

  /** Flies along with the car and looks back at a driver who has stopped. */
  follow(dt: number, carS: number, speed: number): void {
    if (!this.root.visible) {
      this.ahead = AHEAD;
      this.aside = ASIDE;
      this.lift = 0;
    }
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const drift = this.calm ? 0 : Math.sin(this.clock * 0.7) * 14;
    this.ahead += (AHEAD + speed * 0.2 + drift - this.ahead) * ease(2.4);
    this.aside += (ASIDE - this.aside) * ease(2.4);
    this.lift += ((this.calm ? 0 : 4 + Math.sin(this.clock * 1.3) * 4) - this.lift) * ease(3);
    this.place(carS, dt, Math.min(0.12, speed / 1400), speed < 25 ? -1.35 : -0.8);
  }

  private place(carS: number, dt: number, lean: number, look: number): void {
    this.root.visible = this.flight.children.length > 0;
    this.clock += dt;
    this.mixer?.update(dt);
    this.loop = Math.min(1, this.loop + dt / LOOP_SECONDS);
    const turn = easeInOut(this.loop) * Math.PI * 2;
    this.pitch += (lean - this.pitch) * (1 - Math.exp(-6 * dt));
    this.look += (look - this.look) * (1 - Math.exp(-4 * dt));
    const road = roadPoint(carS + this.ahead);
    const x = road.x + road.nx * this.aside;
    const z = road.z + road.nz * this.aside;
    // Turn around Tater's middle, not the feet, and swing a little wider than that.
    const height = this.lift + (1 - Math.cos(turn)) * (MIDDLE + 20);
    const swing = Math.sin(turn) * (MIDDLE + 20);
    this.flight.position.set(x + road.tx * swing, road.height + height, z + road.tz * swing);
    this.flight.rotation.set(0, -Math.atan2(road.tz, road.tx), turn - this.pitch, 'YXZ');
    if (this.waist) this.waist.rotation.y = this.look;
    this.shadow.position.set(x, road.height + 0.5, z);
    this.shadow.rotation.y = this.flight.rotation.y;
    const spread = Math.max(0.35, 1 - height / 160);
    this.shadow.scale.set(SHADOW[0] * spread, 1, SHADOW[1] * spread);
  }
}
