import * as THREE from 'three';
import { boostStripSamples, closedCurbIndices, closedRibbonIndices, roadHalfWidth, roadSamples, type RoadSample } from '../engine/road';
import { PALETTE } from './palette';

const ASPHALT = '#4A4E54';
const CURB = '#D5D8DC';
const MARK = '#F4F5F7';
const GROUND = '#E9E7E2';
const BERM = '#DDE2DC';
const SAGE = '#B5C2B7';
const BIRCH_CROWN = '#DFC8A6';
const BIRCH = '#E5CBA7';

function asphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(244, 245, 247)';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1400; i += 1) {
      const tone = 90 + Math.floor(Math.random() * 50);
      ctx.fillStyle = `rgba(${tone}, ${tone}, ${tone}, 0.22)`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  return texture;
}

function ribbonGeometry(samples: readonly RoadSample[], half: number, lift: number, drop: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const total = samples[samples.length - 1]?.s || 1;
  samples.forEach((sample) => {
    const u = sample.s / total;
    for (const side of [-1, 1]) {
      positions.push(sample.x + sample.nx * half * side, sample.height + lift, sample.z + sample.nz * half * side);
      uvs.push(u * 12, side === -1 ? 0 : 1);
      positions.push(sample.x + sample.nx * half * side, sample.height - drop, sample.z + sample.nz * half * side);
      uvs.push(u * 12, side === -1 ? 0 : 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(closedRibbonIndices(samples.length));
  geometry.computeVertexNormals();
  return geometry;
}

function lineBoxes(samples: readonly RoadSample[], half: number, dashed: boolean): THREE.Group {
  const group = new THREE.Group();
  const stations = samples;
  const mat = new THREE.MeshStandardMaterial({
    color: MARK,
    roughness: 0.72,
    metalness: 0,
    transparent: true,
    opacity: dashed ? 0.85 : 0.72,
  });
  const stride = dashed ? 5 : 3;
  const marks: number[] = [];
  for (let i = 0; i < stations.length - 1; i += stride) {
    if (!(dashed && Math.floor(i / stride) % 2 === 1)) marks.push(i);
  }
  if (!marks.includes(stations.length - 2)) marks.push(stations.length - 2);
  for (const i of marks) {
    const sample = stations[i];
    if (!sample) continue;
    const sides = dashed ? [0] : [-1, 1];
    for (const side of sides) {
      const edge = dashed ? 0 : half * 0.92 * side;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(dashed ? 18 : 14, 0.42, dashed ? 3.6 : 1.5),
        mat,
      );
      mesh.position.set(sample.x + sample.nx * edge, sample.height + 0.55, sample.z + sample.nz * edge);
      mesh.rotation.y = Math.atan2(sample.tx, sample.tz);
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  }
  return group;
}

function curbStrips(samples: readonly RoadSample[], inner: number, outer: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  samples.forEach((sample) => {
    for (const side of [-1, 1] as const) {
      positions.push(
        sample.x + sample.nx * inner * side,
        sample.height + height,
        sample.z + sample.nz * inner * side,
        sample.x + sample.nx * outer * side,
        sample.height + height * 0.28,
        sample.z + sample.nz * outer * side,
      );
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(closedCurbIndices(samples.length));
  geometry.computeVertexNormals();
  return geometry;
}

function tree(x: number, z: number, y: number, sage: boolean): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 1.05, 16, 10),
    new THREE.MeshStandardMaterial({ color: BIRCH, roughness: 0.82, metalness: 0 }),
  );
  trunk.position.y = 8;
  trunk.castShadow = true;
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(sage ? 6.4 : 5.6, 16, 12),
    new THREE.MeshStandardMaterial({ color: sage ? SAGE : BIRCH_CROWN, roughness: 0.9, metalness: 0 }),
  );
  crown.position.y = 18;
  crown.scale.set(1, 0.82, 1);
  crown.castShadow = true;
  group.add(trunk, crown);
  group.position.set(x, y, z);
  return group;
}

export class RoadScene {
  readonly root = new THREE.Group();
  visible = false;
  private readonly sweepMats: THREE.MeshStandardMaterial[][] = [];

  constructor() {
    this.root.name = 'grounded-road';
    const samples = roadSamples();
    const half = roadHalfWidth(68);
    const asphalt = new THREE.Mesh(
      ribbonGeometry(samples, half, 0, 28),
      new THREE.MeshStandardMaterial({
        color: ASPHALT,
        map: asphaltTexture(),
        roughness: 0.92,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );
    asphalt.receiveShadow = true;
    asphalt.castShadow = false;
    asphalt.name = 'asphalt';

    const curbMat = new THREE.MeshStandardMaterial({ color: CURB, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    const curb = new THREE.Mesh(curbStrips(samples, half + 1.4, half + 9, 4), curbMat);
    curb.castShadow = true;
    curb.receiveShadow = true;
    curb.name = 'stone-curb';

    const berm = new THREE.Mesh(
      ribbonGeometry(samples, half + 46, -1.2, 16),
      new THREE.MeshStandardMaterial({ color: BERM, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    );
    berm.receiveShadow = true;
    berm.name = 'sage-berm';

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(2600, 64),
      new THREE.MeshStandardMaterial({ color: GROUND, roughness: 0.95, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -16;
    ground.receiveShadow = true;
    ground.name = 'stone-ground';

    const marks = lineBoxes(samples, half, true);
    marks.name = 'lane-marks';
    const shoulders = lineBoxes(samples, half, false);
    shoulders.name = 'shoulder-lines';

    this.root.add(ground, berm, asphalt, curb, marks, shoulders);
    this.addFinish(samples[0]!, half);
    this.addBoosts(half);
    this.addLandmarks(samples, half);
    this.root.visible = false;
  }

  step(now: number): void {
    const t = (now / 1000) * 0.55;
    this.sweepMats.forEach((mats, strip) => {
      const sweep = (t + strip * 0.23) % 1;
      mats.forEach((mat, index) => {
        const center = (index + 0.5) / Math.max(1, mats.length);
        const dist = Math.abs(sweep - center);
        mat.emissiveIntensity = 0.16 + Math.max(0, 1 - dist * 3.1) * 0.2;
      });
    });
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.root.visible = on;
  }

  private addFinish(sample: RoadSample, half: number): void {
    const group = new THREE.Group();
    group.name = 'start-finish';
    const cols = 10;
    const rows = 2;
    const span = half * 1.7;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(span / cols - 0.4, 0.16, 11),
          new THREE.MeshStandardMaterial({
            color: (row + col) % 2 === 0 ? PALETTE.tire : PALETTE.lane,
            roughness: 0.78,
            metalness: 0,
          }),
        );
        const across = -span / 2 + ((col + 0.5) * span) / cols;
        const along = (row - 0.5) * 12;
        mesh.position.set(
          sample.x + sample.nx * across + sample.tx * along,
          sample.height + 0.22,
          sample.z + sample.nz * across + sample.tz * along,
        );
        mesh.rotation.y = Math.atan2(sample.tx, sample.tz);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    this.root.add(group);
  }

  private addBoosts(half: number): void {
    const group = new THREE.Group();
    group.name = 'boost-strips';
    const strips = boostStripSamples();
    const armLen = half * 0.92;
    const armThick = 16;
    strips.forEach((sample, index) => {
      const strip = new THREE.Group();
      strip.name = 'boost-strip';
      const mats: THREE.MeshStandardMaterial[] = [];
      for (let chevron = 0; chevron < 3; chevron += 1) {
        const brass = (index + chevron) % 2 === 1;
        const color = brass ? PALETTE.brassSatin : PALETTE.accent;
        const mat = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.28,
          metalness: 0.08,
          emissive: color,
          emissiveIntensity: 0.18,
        });
        mats.push(mat);
        const mark = new THREE.Group();
        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.34, armThick), mat);
          arm.position.set(-armLen * 0.28, 0, side * armLen * 0.28);
          arm.rotation.y = side * 0.72;
          mark.add(arm);
        }
        const along = (chevron - 1) * 46;
        mark.position.set(
          sample.x + sample.tx * along,
          sample.height + 0.26,
          sample.z + sample.tz * along,
        );
        mark.rotation.y = Math.atan2(sample.tx, sample.tz);
        strip.add(mark);
      }
      this.sweepMats.push(mats);
      group.add(strip);
    });
    this.root.add(group);
  }

  private addLandmarks(samples: readonly RoadSample[], half: number): void {
    const usable = samples.slice(0, -1);
    const trees = new THREE.Group();
    trees.name = 'model-trees';
    let planted = 0;
    for (let i = 8; i < usable.length && planted < 10; i += 22) {
      const sample = usable[i];
      if (!sample) continue;
      const side = planted % 2 === 0 ? 1 : -1;
      const offset = half + 28 + (planted % 3) * 8;
      trees.add(tree(sample.x + sample.nx * offset * side, sample.z + sample.nz * offset * side, sample.height - 1, planted % 2 === 0));
      planted += 1;
    }
    const posts = new THREE.Group();
    posts.name = 'road-posts';
    const postMat = new THREE.MeshStandardMaterial({ color: BIRCH, roughness: 0.8, metalness: 0 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: CURB, roughness: 0.88, metalness: 0 });
    for (let i = 0; i < 4; i += 1) {
      const sample = usable[Math.floor((i + 1) * usable.length / 6)];
      if (!sample) continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 7, 8), i % 2 === 0 ? postMat : stoneMat);
      post.position.set(sample.x + sample.nx * (half + 16), sample.height + 3.2, sample.z + sample.nz * (half + 16));
      post.castShadow = true;
      posts.add(post);
    }
    this.root.add(trees, posts);
  }
}
