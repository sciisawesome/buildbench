import * as THREE from 'three';
import { closedRibbonIndices, roadHalfWidth, roadSamples, type RoadSample } from '../engine/road';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { PALETTE } from './palette';
import { contactShadow, shadowFloor } from './studio';
import { createRevealUniforms, ensureRoadRevealAttributes, patchRevealTree, setReveal, setStripReveal, type RevealUniforms } from './reveal';
import { projectRoad, roadHeight, roadLength, START_LINE_S } from '../engine/road';

/** Extra stations between the ones the physics uses, along the true curve, so the edges draw smooth. */
function smoothSamples(samples: readonly RoadSample[]): RoadSample[] {
  const total = samples[samples.length - 1]?.s ?? 0;
  const out: RoadSample[] = [];
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    const span = b.s - a.s;
    const steps = Math.max(1, Math.round(span / 5));
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = (t3 - 2 * t2 + t) * span;
      const h01 = 3 * t2 - 2 * t3;
      const h11 = (t3 - t2) * span;
      const tx = a.tx + (b.tx - a.tx) * t;
      const tz = a.tz + (b.tz - a.tz) * t;
      const len = Math.hypot(tx, tz) || 1;
      const s = a.s + span * t;
      out.push({
        s,
        x: h00 * a.x + h10 * a.tx + h01 * b.x + h11 * b.tx,
        z: h00 * a.z + h10 * a.tz + h01 * b.z + h11 * b.tz,
        height: roadHeight(s, total),
        tx: tx / len,
        tz: tz / len,
        nx: -tz / len,
        nz: tx / len,
      });
    }
  }
  out.push({ ...out[0]!, s: total });
  return out;
}

function ribbonGeometry(samples: readonly RoadSample[], half: number, lift: number, drop: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const total = samples[samples.length - 1]?.s || 1;
  const roadS: number[] = [];
  const roadLat: number[] = [];
  samples.forEach((sample) => {
    const u = sample.s / total;
    for (const side of [-1, 1]) {
      positions.push(sample.x + sample.nx * half * side, sample.height + lift, sample.z + sample.nz * half * side);
      uvs.push(u * 12, side === -1 ? 0 : 1);
      roadS.push(sample.s);
      roadLat.push(half * side);
      positions.push(sample.x + sample.nx * half * side, sample.height - drop, sample.z + sample.nz * half * side);
      uvs.push(u * 12, side === -1 ? 0 : 1);
      roadS.push(sample.s);
      roadLat.push(half * side);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('roadS', new THREE.Float32BufferAttribute(roadS, 1));
  geometry.setAttribute('roadLat', new THREE.Float32BufferAttribute(roadLat, 1));
  geometry.setIndex(closedRibbonIndices(samples.length));
  geometry.computeVertexNormals();
  return geometry;
}

function laneMarks(samples: readonly RoadSample[]): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.roadMark, roughness: CLAY_ROUGHNESS, metalness: 0 });
  for (let i = 0; i < samples.length - 1; i += 6) {
    const sample = samples[i];
    if (!sample || Math.abs(sample.s - START_LINE_S) < 34) continue;
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(5, 1.2, 30, 3, 0.55), mat);
    mesh.position.set(sample.x, sample.height + 0.1, sample.z);
    mesh.rotation.y = Math.atan2(sample.tx, sample.tz);
    mesh.receiveShadow = true;
    ensureRoadRevealAttributes(mesh.geometry, sample.s, 0);
    group.add(mesh);
  }
  return group;
}

const EDGE_STEPS = 8;

/** A rounded rim along both sides of the road. */
function roadEdge(samples: readonly RoadSample[], inner: number, outer: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const roadS: number[] = [];
  const roadLat: number[] = [];
  const indices: number[] = [];
  const middle = (inner + outer) / 2;
  const reach = (outer - inner) / 2;
  const row = EDGE_STEPS + 1;
  [-1, 1].forEach((side, strip) => {
    const base = strip * samples.length * row;
    samples.forEach((sample, station) => {
      for (let k = 0; k <= EDGE_STEPS; k += 1) {
        const angle = (k / EDGE_STEPS) * Math.PI;
        const lat = (middle - Math.cos(angle) * reach) * side;
        positions.push(sample.x + sample.nx * lat, sample.height - 1 + Math.sin(angle) * (height + 1), sample.z + sample.nz * lat);
        roadS.push(sample.s);
        roadLat.push(lat);
        if (station === samples.length - 1 || k === EDGE_STEPS) continue;
        const a = base + station * row + k;
        const b = a + row;
        if (side === 1) indices.push(a, b, a + 1, a + 1, b, b + 1);
        else indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('roadS', new THREE.Float32BufferAttribute(roadS, 1));
  geometry.setAttribute('roadLat', new THREE.Float32BufferAttribute(roadLat, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A small pale tree. It gives a sense of speed without competing with the car. */
function tree(x: number, z: number, y: number, index: number): THREE.Group {
  const group = new THREE.Group();
  const size = 0.55 + ((index * 7) % 4) * 0.07;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.8, 26, 20),
    new THREE.MeshStandardMaterial({ color: PALETTE.roadMark, roughness: CLAY_ROUGHNESS, metalness: 0 }),
  );
  trunk.position.y = 12;
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(17, 28, 18),
    new THREE.MeshStandardMaterial({ color: PALETTE.clayCream, roughness: CLAY_ROUGHNESS, metalness: 0 }),
  );
  crown.position.y = 42;
  crown.scale.set(1, 1.3, 1);
  trunk.castShadow = crown.castShadow = true;
  trunk.receiveShadow = crown.receiveShadow = true;
  const contact = contactShadow(46, 34);
  contact.position.y = 0.4;
  group.add(trunk, crown, contact);
  group.userData.size = size;
  group.scale.setScalar(size);
  group.position.set(x, y, z);
  return group;
}

export class RoadScene {
  readonly root = new THREE.Group();
  visible = false;
  private readonly sweepMats: THREE.MeshStandardMaterial[][] = [];
  private readonly reveal: RevealUniforms = createRevealUniforms(0);
  private landmarks: THREE.Object3D[] = [];

  constructor() {
    this.root.name = 'grounded-road';
    const samples = roadSamples();
    const drawn = smoothSamples(samples);
    const half = roadHalfWidth(68);
    const asphalt = new THREE.Mesh(
      ribbonGeometry(drawn, half + 2, 0, 1),
      new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
    );
    asphalt.receiveShadow = true;
    asphalt.castShadow = false;
    asphalt.name = 'asphalt';

    const curb = new THREE.Mesh(
      roadEdge(drawn, half, half + 11, 4.5),
      new THREE.MeshStandardMaterial({ color: PALETTE.roadEdge, roughness: CLAY_ROUGHNESS, metalness: 0, side: THREE.DoubleSide }),
    );
    curb.receiveShadow = true;
    curb.name = 'stone-curb';

    // The roadside is the white page. It only catches shadows.
    const roadside = new THREE.Mesh(ribbonGeometry(drawn, half + 110, -1.2, 0), shadowFloor());
    roadside.receiveShadow = true;
    roadside.name = 'roadside';

    const marks = laneMarks(samples);
    marks.name = 'lane-marks';

    this.root.add(roadside, asphalt, curb, marks);
    this.addFinish(drawn.find((sample) => sample.s >= START_LINE_S) ?? drawn[0]!, half);
    this.addLandmarks(samples, half);
    patchRevealTree(asphalt, this.reveal);
    patchRevealTree(curb, this.reveal);
    patchRevealTree(marks, this.reveal);
    const finish = this.root.getObjectByName('start-finish');
    if (finish) patchRevealTree(finish, this.reveal);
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
    const cols = 14;
    const rows = 2;
    const span = half * 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(span / cols, 0.16, 12),
          new THREE.MeshStandardMaterial({
            color: (row + col) % 2 === 0 ? PALETTE.clayTire : PALETTE.roadEdge,
            roughness: CLAY_ROUGHNESS,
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
        ensureRoadRevealAttributes(mesh.geometry, sample.s, across);
        group.add(mesh);
      }
    }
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
      const offset = half + 44 + (planted % 3) * 12;
      const item = tree(sample.x + sample.nx * offset * side, sample.z + sample.nz * offset * side, sample.height - 1.2, planted);
      item.userData.s = sample.s;
      trees.add(item);
      planted += 1;
    }
    this.root.add(trees);
    this.landmarks = [trees];
  }

  setReveal(radius: number, originX: number, originZ: number, enabled: boolean): void {
    setReveal(this.reveal, radius, originX, originZ, enabled);
    this.growTrees(0, 0, 0, false);
  }

  setStripReveal(x: number, z: number, along: number, halfWidth: number, enabled: boolean): void {
    const carS = projectRoad(x, z).s;
    setStripReveal(this.reveal, carS, along, halfWidth, roadLength(), enabled);
    this.growTrees(carS, along, halfWidth, enabled);
  }

  /** The trees pop up one after another as the road reaches them. */
  private growTrees(carS: number, along: number, halfWidth: number, enabled: boolean): void {
    const total = roadLength();
    for (const group of this.landmarks) {
      group.visible = true;
      for (const item of group.children) {
        const { s, size } = item.userData as { s: number; size: number };
        const away = Math.min(Math.abs(s - carS), total - Math.abs(s - carS));
        const grown = enabled ? Math.min(1, Math.max(0, (along - away) / 260)) * Math.min(1, halfWidth / 110) : 1;
        item.visible = grown > 0.12;
        item.scale.setScalar(size * Math.max(0.02, grown * (1.25 - 0.25 * grown)));
      }
    }
  }
}
