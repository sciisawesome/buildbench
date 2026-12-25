import * as THREE from 'three';
import { closedRibbonIndices, roadHalfWidth, roadSamples, type RoadSample } from '../engine/road';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { PALETTE } from './palette';
import { contactShadow, shadowFloor } from './studio';
import { createRevealUniforms, ensureRoadRevealAttributes, patchRevealTree, setReveal, setStripReveal, type RevealUniforms } from './reveal';
import { projectRoad, roadLength } from '../engine/road';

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
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.roadEdge, roughness: CLAY_ROUGHNESS, metalness: 0 });
  for (let i = 0; i < samples.length - 1; i += 6) {
    const sample = samples[i];
    if (!sample) continue;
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

const CROWNS = [PALETTE.clayTeal, PALETTE.clayBody, PALETTE.clayFrame];

/** A potato-shaped tree, painted like the car. */
function tree(x: number, z: number, y: number, index: number): THREE.Group {
  const group = new THREE.Group();
  const size = 1 + ((index * 7) % 4) * 0.14;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.8, 26, 20),
    new THREE.MeshStandardMaterial({ color: PALETTE.clayWood, roughness: CLAY_ROUGHNESS, metalness: 0 }),
  );
  trunk.position.y = 12;
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(17, 40, 28),
    new THREE.MeshStandardMaterial({ color: CROWNS[index % CROWNS.length], roughness: CLAY_ROUGHNESS, metalness: 0 }),
  );
  crown.position.y = 42;
  crown.scale.set(1, 1.3, 1);
  trunk.castShadow = crown.castShadow = true;
  trunk.receiveShadow = crown.receiveShadow = true;
  const contact = contactShadow(46, 34);
  contact.position.y = 0.4;
  group.add(trunk, crown, contact);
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
    const half = roadHalfWidth(68);
    const asphalt = new THREE.Mesh(
      ribbonGeometry(samples, half + 2, 0, 1),
      new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
    );
    asphalt.receiveShadow = true;
    asphalt.castShadow = false;
    asphalt.name = 'asphalt';

    const curb = new THREE.Mesh(
      roadEdge(samples, half, half + 11, 4.5),
      new THREE.MeshStandardMaterial({ color: PALETTE.roadEdge, roughness: CLAY_ROUGHNESS, metalness: 0, side: THREE.DoubleSide }),
    );
    curb.receiveShadow = true;
    curb.name = 'stone-curb';

    // The roadside is the white page. It only catches shadows.
    const roadside = new THREE.Mesh(ribbonGeometry(samples, half + 110, -1.2, 0), shadowFloor());
    roadside.receiveShadow = true;
    roadside.name = 'roadside';

    const marks = laneMarks(samples);
    marks.name = 'lane-marks';

    this.root.add(roadside, asphalt, curb, marks);
    this.addFinish(samples[0]!, half);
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
    const cols = 10;
    const rows = 2;
    const span = half * 1.7;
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
      trees.add(tree(sample.x + sample.nx * offset * side, sample.z + sample.nz * offset * side, sample.height - 1.2, planted));
      planted += 1;
    }
    this.root.add(trees);
    this.landmarks = [trees];
  }

  setReveal(radius: number, originX: number, originZ: number, enabled: boolean): void {
    setReveal(this.reveal, radius, originX, originZ, enabled);
    this.setLandmarksVisible(true);
  }

  setStripReveal(x: number, z: number, along: number, halfWidth: number, enabled: boolean): void {
    const carS = projectRoad(x, z).s;
    setStripReveal(this.reveal, carS, along, halfWidth, roadLength(), enabled);
    this.setLandmarksVisible(!enabled);
  }

  setLandmarksVisible(on: boolean): void {
    for (const item of this.landmarks) item.visible = on;
  }
}
