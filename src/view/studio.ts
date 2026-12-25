import * as THREE from 'three';
import { PALETTE } from './palette';

/**
 * The white room from the potato entrance: one big soft window on the left, a gentle light
 * from behind, and a floor that is the page itself. Change the look of both light and shadow here.
 */
export const STUDIO = {
  keyColor: '#FFF4E6',
  keyIntensity: 2.1,
  keyFrom: new THREE.Vector3(-120, 235, 128),
  backIntensity: 1.1,
  roomIntensity: 0.62,
  shadowOpacity: 0.1,
  contactOpacity: 0.4,
} as const;

const SHADOW_REACH = 260;

export class StudioLight {
  private readonly key = new THREE.DirectionalLight(STUDIO.keyColor, STUDIO.keyIntensity);

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(PALETTE.page, 1);
    scene.background = new THREE.Color(PALETTE.page);
    scene.environment = roomTexture(renderer);
    scene.environmentIntensity = STUDIO.roomIntensity;

    const { key } = this;
    key.castShadow = true;
    key.shadow.mapSize.setScalar(2048);
    Object.assign(key.shadow.camera, {
      left: -SHADOW_REACH,
      right: SHADOW_REACH,
      top: SHADOW_REACH,
      bottom: -SHADOW_REACH,
      near: 10,
      far: 900,
    });
    key.shadow.normalBias = 0.6;
    key.shadow.radius = 4;
    const back = new THREE.DirectionalLight(PALETTE.page, STUDIO.backIntensity);
    back.position.set(120, 120, -180);
    scene.add(key, key.target, back);
    this.follow(0, 0);
  }

  /** Keeps the shadow centered on the car. */
  follow(x: number, z: number): void {
    this.key.target.position.set(x, 0, z);
    this.key.position.copy(STUDIO.keyFrom).add(this.key.target.position);
    this.key.target.updateMatrixWorld();
  }
}

/** Shows shadows and nothing else, so the ground stays the color of the page. */
export function shadowFloor(): THREE.ShadowMaterial {
  return new THREE.ShadowMaterial({ color: PALETTE.clayShadow, opacity: STUDIO.shadowOpacity });
}

const contactGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let contactMaterial: THREE.MeshBasicMaterial | null = null;

/** The soft dark patch where something touches the ground. */
export function contactShadow(width: number, depth: number): THREE.Mesh {
  contactMaterial ??= new THREE.MeshBasicMaterial({
    map: contactTexture(),
    transparent: true,
    opacity: STUDIO.contactOpacity,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(contactGeometry, contactMaterial);
  mesh.scale.set(width, 1, depth);
  mesh.renderOrder = 1;
  mesh.userData.shared = true;
  return mesh;
}

function contactTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i += 1) fade.addColorStop(i / 8, `rgba(58, 47, 40, ${(1 - i / 8) ** 2})`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

function roomTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const walls = new THREE.SphereGeometry(10, 32, 16);
  const position = walls.getAttribute('position');
  const low = new THREE.Color('#CFC4B8');
  const high = new THREE.Color(PALETTE.page);
  const mix = new THREE.Color();
  const tint: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    mix.copy(low).lerp(high, THREE.MathUtils.smootherstep(position.getY(i) / 10, -0.5, 0.5));
    tint.push(mix.r, mix.g, mix.b);
  }
  walls.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const wallMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  const paneMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), side: THREE.DoubleSide });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), paneMaterial);
  pane.position.set(-6, 5, 4);
  pane.lookAt(0, 0, 0);
  room.add(new THREE.Mesh(walls, wallMaterial), pane);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.04);
  pmrem.dispose();
  walls.dispose();
  pane.geometry.dispose();
  wallMaterial.dispose();
  paneMaterial.dispose();
  return texture;
}
