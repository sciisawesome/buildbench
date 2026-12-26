import * as THREE from 'three';
import { ROAD_BREAKS, roadEdges } from '../engine/breaks';
import { ROAD_RIM } from '../engine/fall';
import { roadHalfWidth, roadPoint } from '../engine/road';
import { CLAY_ROUGHNESS } from '../framework/sink-three';
import { PALETTE } from './palette';
import { ensureRoadRevealAttributes, patchRevealTree, type RevealUniforms } from './reveal';

const GRAVITY = 1300;
/** Seconds before the car would get there that a piece starts to shake. */
const WARNING = 1.75;
const SHAKES = 0.22;
const PIECE = 52;
const THICK = 13;
const GONE_BELOW = -900;

interface Piece {
  mesh: THREE.Group;
  home: THREE.Vector3;
  gap: number;
  s: number;
  /** Seconds since it started to shake, or -1 while the road still holds. */
  since: number;
  wait: number;
  spin: THREE.Vector3;
}

/** The parts of the road that shake loose and drop as the car comes near. What stays is the road itself. */
export class LooseRoad {
  readonly root = new THREE.Group();
  private readonly pieces: Piece[] = [];
  private started = new Set<number>();

  constructor(reveal: RevealUniforms) {
    this.root.name = 'loose-road';
    const half = roadHalfWidth(68);
    const top = new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    const rim = new THREE.MeshStandardMaterial({ color: PALETTE.roadEdge, roughness: CLAY_ROUGHNESS, metalness: 0, side: THREE.DoubleSide });
    ROAD_BREAKS.forEach((gap, index) => {
      const rows = Math.round((gap.to - gap.from) / PIECE);
      for (const side of [-1, 1]) {
        if ((side > 0 ? gap.right : gap.left) * side > half - 1) continue;
        for (let row = 0; row < rows; row += 1) {
          const from = gap.from + ((gap.to - gap.from) * row) / rows;
          const to = gap.from + ((gap.to - gap.from) * (row + 1)) / rows;
          const cut = (s: number) => {
            const edges = roadEdges(s);
            return (side > 0 ? edges.right : -edges.left) + ROAD_RIM;
          };
          // Two pieces across where the gap is wide, split a little unevenly.
          const inner = Math.min(cut(from), cut(to));
          const split = half - inner > 70 ? inner + (half - inner) * (0.5 + noise(index * 40 + row, side) * 0.1) : null;
          const middle = (from + to) / 2;
          const add = (lat: (s: number) => number, out: (s: number) => number, withRim: boolean) => {
            const at = roadPoint(middle);
            const across = ((lat(middle) + out(middle)) / 2) * side;
            const home = new THREE.Vector3(at.x + at.nx * across, at.height, at.z + at.nz * across);
            const group = new THREE.Group();
            group.add(new THREE.Mesh(slab(from, to, lat, out, side, 0, THICK, home), top));
            if (withRim) group.add(new THREE.Mesh(slab(from, to, () => half, () => half + ROAD_RIM, side, 3.4, THICK + 3.4, home), rim));
            for (const child of group.children) {
              const mesh = child as THREE.Mesh;
              mesh.receiveShadow = true;
              ensureRoadRevealAttributes(mesh.geometry, middle, across);
            }
            group.position.copy(home);
            this.root.add(group);
            const seed = this.pieces.length;
            this.pieces.push({
              mesh: group,
              home,
              gap: index,
              s: middle,
              since: -1,
              wait: (noise(seed, 3) + 1) * 0.07,
              spin: new THREE.Vector3(noise(seed, 4) * 2.4, noise(seed, 5), noise(seed, 6) * 2.4),
            });
          };
          if (split === null) add(cut, () => half, true);
          else {
            add(cut, () => split, false);
            add((s) => Math.max(split, cut(s)), () => half, true);
          }
        }
      }
    });
    patchRevealTree(this.root, reveal);
  }

  reset(): void {
    this.started = new Set();
    for (const piece of this.pieces) {
      piece.since = -1;
      piece.mesh.visible = true;
      piece.mesh.position.copy(piece.home);
      piece.mesh.rotation.set(0, 0, 0);
    }
  }

  /** Returns true when the next stretch of road starts to go. */
  step(dt: number, carS: number, speed: number, still: boolean): boolean {
    let broke = false;
    for (const piece of this.pieces) {
      if (piece.since < 0) {
        const ahead = piece.s - carS;
        if (ahead < -400 || ahead > Math.max(200, speed) * WARNING) continue;
        piece.since = 0;
        if (!this.started.has(piece.gap)) {
          this.started.add(piece.gap);
          broke = true;
        }
      }
      if (!piece.mesh.visible) continue;
      piece.since += dt;
      const falling = piece.since - SHAKES - piece.wait;
      if (still) piece.mesh.visible = false;
      else if (falling < 0) {
        piece.mesh.position.y = piece.home.y + Math.sin(piece.since * 70 + piece.s) * 1.6;
        piece.mesh.rotation.x = Math.sin(piece.since * 60 + piece.s) * 0.02;
      } else {
        piece.mesh.position.y = piece.home.y - (GRAVITY * falling * falling) / 2;
        piece.mesh.rotation.set(piece.spin.x * falling, piece.spin.y * falling, piece.spin.z * falling);
        piece.mesh.visible = piece.mesh.position.y > GONE_BELOW;
      }
    }
    return broke;
  }
}

/** A flat piece that follows the road, around its own middle. */
function slab(
  from: number,
  to: number,
  inner: (s: number) => number,
  outer: (s: number) => number,
  side: number,
  lift: number,
  thick: number,
  home: THREE.Vector3,
): THREE.BufferGeometry {
  const steps = 4;
  const rows = Array.from({ length: steps + 1 }, (_, i) => {
    // A hair of space between pieces draws the crack.
    const s = from + 0.6 + ((to - from - 1.2) * i) / steps;
    const at = roadPoint(s);
    const spot = (lat: number, down: number) =>
      new THREE.Vector3(at.x + at.nx * lat * side, at.height + lift - down, at.z + at.nz * lat * side).sub(home);
    const a = inner(s) + 0.6;
    const b = Math.max(a, outer(s));
    return [spot(a, 0), spot(b, 0), spot(b, thick), spot(a, thick)] as const;
  });
  const at: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    const order = side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const p of order) at.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < steps; i += 1) {
    const near = rows[i]!;
    const far = rows[i + 1]!;
    for (let k = 0; k < 4; k += 1) quad(near[k]!, near[(k + 1) % 4]!, far[(k + 1) % 4]!, far[k]!);
  }
  const [a, b, c, d] = rows[0]!;
  quad(a, d, c, b);
  const [e, f, g, h] = rows[steps]!;
  quad(e, f, g, h);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The same number every time, from -1 to 1. */
function noise(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}
