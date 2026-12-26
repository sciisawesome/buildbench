import * as THREE from 'three';
import { ROAD_RIM } from '../engine/fall';
import { closedRibbonIndices, roadHalfWidth, roadSamples, type RoadSample } from '../engine/road';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { roadEdges } from '../engine/breaks';
import { LooseRoad } from './loose-road';
import { PALETTE } from './palette';
import { shadowFloor, STUDIO } from './studio';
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

/** How far the road reaches on one side at a distance along it. */
type Reach = (s: number, side: number) => number;

/** The road as it is once the loose pieces are gone. */
const reach: Reach = (s, side) => {
  const edges = roadEdges(s);
  return side > 0 ? edges.right : -edges.left;
};

function ribbonGeometry(samples: readonly RoadSample[], edge: Reach, lift: number, drop: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const total = samples[samples.length - 1]?.s || 1;
  const roadS: number[] = [];
  const roadLat: number[] = [];
  samples.forEach((sample) => {
    const u = sample.s / total;
    for (const side of [-1, 1]) {
      const half = edge(sample.s, side);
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
    if (!sample || reach(sample.s, 1) < 12 || reach(sample.s, -1) < 12 || Math.abs(sample.s - START_LINE_S) < 34) continue;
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
/** Below the rim, the side of the road: how far in and how far down. The road hangs in the white, so it needs a side. */
const ROAD_SIDE = [
  [0, 9],
  [1.5, 13],
  [6, 16],
] as const;

/** A rounded rim along both sides of the road, and the side of the road below it. */
function roadEdge(samples: readonly RoadSample[], width: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const roadS: number[] = [];
  const roadLat: number[] = [];
  const indices: number[] = [];
  const last = EDGE_STEPS + ROAD_SIDE.length;
  const row = last + 1;
  [-1, 1].forEach((side, strip) => {
    const base = strip * samples.length * row;
    samples.forEach((sample, station) => {
      const middle = reach(sample.s, side) + width / 2;
      for (let k = 0; k <= last; k += 1) {
        const angle = (Math.min(k, EDGE_STEPS) / EDGE_STEPS) * Math.PI;
        const [inward, down] = ROAD_SIDE[k - EDGE_STEPS - 1] ?? [0, 0];
        const lat = (middle - Math.cos(angle) * (width / 2) - inward) * side;
        positions.push(sample.x + sample.nx * lat, sample.height - 1 + Math.sin(angle) * (height + 1) - down, sample.z + sample.nz * lat);
        roadS.push(sample.s);
        roadLat.push(lat);
        if (station === samples.length - 1 || k === last) continue;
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

export class RoadScene {
  readonly root = new THREE.Group();
  visible = false;
  private readonly sweepMats: THREE.MeshStandardMaterial[][] = [];
  readonly loose: LooseRoad;
  private readonly roadside: THREE.Mesh<THREE.BufferGeometry, THREE.ShadowMaterial>;
  private readonly reveal: RevealUniforms = createRevealUniforms(0);

  constructor() {
    this.root.name = 'grounded-road';
    const samples = roadSamples();
    const drawn = smoothSamples(samples);
    const half = roadHalfWidth(68);
    const asphalt = new THREE.Mesh(
      ribbonGeometry(drawn, (s, side) => reach(s, side) + 2, 0, 1),
      new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
    );
    asphalt.receiveShadow = true;
    asphalt.castShadow = false;
    asphalt.name = 'asphalt';

    const curb = new THREE.Mesh(
      roadEdge(drawn, ROAD_RIM, 4.5),
      new THREE.MeshStandardMaterial({ color: PALETTE.roadEdge, roughness: CLAY_ROUGHNESS, metalness: 0, side: THREE.DoubleSide }),
    );
    curb.receiveShadow = true;
    curb.name = 'stone-curb';

    this.roadside = new THREE.Mesh(ribbonGeometry(drawn, () => half + 110, -1.2, 0), shadowFloor());
    this.roadside.receiveShadow = true;
    this.roadside.name = 'roadside';

    const marks = laneMarks(samples);
    marks.name = 'lane-marks';

    this.loose = new LooseRoad(this.reveal);
    this.root.add(this.roadside, asphalt, curb, marks, this.loose.root);
    this.addFinish(drawn.find((sample) => sample.s >= START_LINE_S) ?? drawn[0]!, half);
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

  setReveal(radius: number, originX: number, originZ: number, enabled: boolean): void {
    setReveal(this.reveal, radius, originX, originZ, enabled);
    this.roadside.visible = false;
  }

  setStripReveal(x: number, z: number, along: number, halfWidth: number, enabled: boolean): void {
    const carS = projectRoad(x, z).s;
    setStripReveal(this.reveal, carS, along, halfWidth, roadLength(), enabled);
    // The bench floor catches the car's shadow until the road is wide enough to do it.
    this.roadside.visible = enabled;
    this.roadside.material.opacity = STUDIO.shadowOpacity * Math.max(0, 1 - halfWidth / roadHalfWidth(68));
  }
}
