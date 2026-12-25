import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { easeInOut } from '../engine/handover';
import { roadPoint } from '../engine/road';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { contactShadow } from './studio';

/** The crew's models are about one unit tall. The car is built in millimetres. */
const SCALE = 64;
/** The exit starts this far into the drive-off, and goes this far up the road and into the air. */
const EXIT_FROM = 0.5;
const EXIT_SECONDS = 0.6;
const EXIT_AHEAD = 420;
const EXIT_CLIMB = 520;
const SHADOW = [70, 44] as const;

/** Tater on the paint broom. Sweeps the road into place during the drive-off, then flies away. */
export class Tater {
  readonly root = new THREE.Group();
  private readonly flight = new THREE.Group();
  private readonly shadow = contactShadow(...SHADOW);
  private mixer: THREE.AnimationMixer | null = null;
  /** How far ahead of the car the broom has got, before the exit. */
  private reach = 0;
  private exit = 0;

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
      this.flight.add(model);
      const idle = gltf.animations[0];
      if (idle) {
        this.mixer = new THREE.AnimationMixer(model);
        this.mixer.clipAction(idle).play();
      }
    } catch {
      this.root.visible = false;
    }
  }

  hide(): void {
    this.root.visible = false;
  }

  /**
   * Swoops in over the car, races up the middle, then climbs away. `t` runs from 0 to 1, and Tater is gone at 1.
   * Returns how far ahead of the car the road is painted.
   */
  paintRoad(t: number, carS: number, dt: number): number {
    this.reach = -230 + 560 * easeInOut(t / 0.6);
    this.exit = Math.max(0, (t - EXIT_FROM) / (1 - EXIT_FROM));
    this.place(carS, dt);
    return this.reach;
  }

  /** Clears Tater out of the way when the driver takes over before the drive-off is finished. */
  flyOff(dt: number, carS: number): void {
    if (!this.root.visible) return;
    this.exit += dt / EXIT_SECONDS;
    this.place(carS, dt);
  }

  private place(carS: number, dt: number): void {
    this.root.visible = this.flight.children.length > 0 && this.exit < 1;
    if (!this.root.visible) return;
    this.mixer?.update(dt);
    const away = this.exit ** 2;
    const road = roadPoint(carS + this.reach + EXIT_AHEAD * away);
    // High over the car, then down to the road ahead of it.
    const height = 78 * Math.max(0, 1 - Math.abs(this.reach) / 150) ** 0.7 + EXIT_CLIMB * away;
    this.flight.position.set(road.x, road.height + height, road.z);
    this.flight.rotation.set(0, -Math.atan2(road.tz, road.tx), 0.55 * easeInOut(this.exit * 1.5) - 0.16, 'YXZ');
    this.shadow.position.set(road.x, road.height + 0.5, road.z);
    this.shadow.rotation.y = this.flight.rotation.y;
    const spread = Math.max(0, 1 - height / 160);
    this.shadow.visible = spread > 0;
    this.shadow.scale.set(SHADOW[0] * spread, 1, SHADOW[1] * spread);
  }
}
