import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GeometrySink, Handle, Mm, PartVisual, Vec3 } from './types';
import { PALETTE } from '../view/palette';

export type MaterialRole =
  | 'structure'
  | 'body'
  | 'wheel'
  | 'disc'
  | 'hub'
  | 'metal'
  | 'steering'
  | 'clip'
  | 'axle'
  | 'ghost'
  | 'bore'
  | 'recess';

/** Same matte finish as the potatoes' skin. */
export const CLAY_ROUGHNESS = 0.62;

const ROLE_COLORS: Record<MaterialRole, string> = {
  structure: PALETTE.clayFrame,
  body: PALETTE.clayBody,
  wheel: PALETTE.clayTire,
  disc: PALETTE.clayDisc,
  hub: PALETTE.clayBody,
  metal: PALETTE.clayBody,
  steering: PALETTE.clayWood,
  clip: PALETTE.clayWood,
  axle: PALETTE.clayWood,
  ghost: PALETTE.clayFrame,
  bore: PALETTE.clayWood,
  recess: PALETTE.clayWood,
};

function asObject(handle: Handle): THREE.Object3D {
  return handle as THREE.Object3D;
}

function orientAxis(object: THREE.Object3D, axis: 'x' | 'y' | 'z'): void {
  if (axis === 'x') object.rotation.z = Math.PI / 2;
  if (axis === 'z') object.rotation.x = Math.PI / 2;
}

function place(object: THREE.Object3D, at?: Vec3): void {
  if (!at) return;
  object.position.set(at[0], at[1], at[2]);
}

export class ThreeSink implements GeometrySink {
  readonly group = new THREE.Group();
  private readonly materials: Record<MaterialRole, THREE.MeshStandardMaterial>;
  private role: MaterialRole = 'structure';

  constructor() {
    const clay = (role: MaterialRole) =>
      new THREE.MeshStandardMaterial({ color: ROLE_COLORS[role], roughness: CLAY_ROUGHNESS, metalness: 0 });
    this.materials = {
      structure: clay('structure'),
      body: clay('body'),
      wheel: clay('wheel'),
      disc: clay('disc'),
      hub: clay('hub'),
      metal: clay('metal'),
      steering: clay('steering'),
      clip: clay('clip'),
      axle: clay('axle'),
      ghost: clay('ghost'),
      bore: clay('bore'),
      recess: clay('recess'),
    };
    this.materials.bore.side = THREE.DoubleSide;
    this.materials.ghost.transparent = true;
    this.materials.ghost.opacity = 0.32;
  }

  setRole(role: MaterialRole): void {
    this.role = role;
  }

  box(size: Vec3, at?: Vec3): Handle {
    const radius = softRadius(Math.min(size[0], size[1], size[2]));
    return this.mesh(new RoundedBoxGeometry(size[0], size[1], size[2], radius > 0.8 ? 2 : 1, radius), at);
  }

  cylinder(radius: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3, segments = roundSegments(radius)): Handle {
    const soft = softRadius(Math.min(radius * 2, height));
    // The extra point just inside each rim keeps the flat ends shaded flat.
    const flat = (radius - soft) * 0.96;
    const profile = [
      new THREE.Vector2(0, -height / 2),
      new THREE.Vector2(flat, -height / 2),
      ...corner(radius - soft, -height / 2 + soft, soft, -Math.PI / 2),
      ...corner(radius - soft, height / 2 - soft, soft, 0),
      new THREE.Vector2(flat, height / 2),
      new THREE.Vector2(0, height / 2),
    ];
    const mesh = this.mesh(new THREE.LatheGeometry(profile, segments), at);
    orientAxis(asObject(mesh), axis);
    return mesh;
  }

  ball(radius: Mm, at?: Vec3): Handle {
    return this.mesh(new THREE.SphereGeometry(radius, 24, 16), at);
  }

  tube(outerR: Mm, innerR: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3, round?: Mm): Handle {
    const inner = Math.max(0.2, innerR);
    const wall = Math.min(outerR - inner, height);
    const soft = round === undefined ? softRadius(wall) : Math.min(round, wall * 0.49);
    const half = height / 2;
    const profile = [
      ...corner(outerR - soft, -half + soft, soft, -Math.PI / 2),
      ...corner(outerR - soft, half - soft, soft, 0),
      ...corner(inner + soft, half - soft, soft, Math.PI / 2),
      ...corner(inner + soft, -half + soft, soft, Math.PI),
    ];
    const first = profile[0];
    if (first) profile.push(first.clone());
    const mesh = this.mesh(new THREE.LatheGeometry(profile, roundSegments(outerR)), at);
    orientAxis(asObject(mesh), axis);
    return mesh;
  }

  extrudeBeveled(points: readonly (readonly [number, number])[], depth: Mm): Handle {
    const shape = new THREE.Shape();
    const first = points[0];
    if (!first) return this.box([1, 1, 1]);
    shape.moveTo(first[0], first[1]);
    for (let i = 1; i < points.length; i += 1) {
      const pt = points[i];
      if (!pt) continue;
      const next = points[i + 1];
      if (next && i < points.length - 1) {
        shape.quadraticCurveTo(pt[0], pt[1], (pt[0] + next[0]) / 2, (pt[1] + next[1]) / 2);
      } else {
        shape.lineTo(pt[0], pt[1]);
      }
    }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 1.6,
      bevelSize: 0.65,
      bevelSegments: 4,
      // An outline with many points is already close to its curve.
      curveSegments: points.length > 12 ? 2 : 12,
    });
    geometry.translate(0, 0, -depth / 2);
    return this.mesh(smooth(geometry));
  }

  extrudePolygon(points: readonly (readonly [number, number])[], depth: Mm, axis: 'x' | 'y' | 'z'): Handle {
    const shape = new THREE.Shape();
    const first = points[0];
    if (!first) {
      return this.box([1, 1, 1]);
    }
    shape.moveTo(first[0], first[1]);
    for (let i = 1; i < points.length; i += 1) {
      const pt = points[i];
      if (pt) shape.lineTo(pt[0], pt[1]);
    }
    shape.closePath();
    const geometry = softExtrude(shape, depth, Math.min(0.3, depth * 0.2));
    const mesh = this.mesh(geometry);
    const object = asObject(mesh);
    if (axis === 'x') object.rotation.y = Math.PI / 2;
    if (axis === 'y') object.rotation.x = -Math.PI / 2;
    return mesh;
  }

  extrudePlate(
    outline: readonly (readonly [number, number])[],
    holes: readonly { x: number; y: number; r: number }[],
    depth: number,
  ): Handle {
    const shape = new THREE.Shape();
    const first = outline[0];
    if (!first) return this.box([1, 1, 1]);
    shape.moveTo(first[0], first[1]);
    for (let i = 1; i < outline.length; i += 1) {
      const pt = outline[i];
      if (pt) shape.lineTo(pt[0], pt[1]);
    }
    shape.closePath();
    for (const hole of holes) {
      const path = new THREE.Path();
      path.absarc(hole.x, hole.y, hole.r, 0, Math.PI * 2, true);
      shape.holes.push(path);
    }
    const geometry = softExtrude(shape, depth, softRadius(depth));
    const mesh = this.mesh(geometry);
    const object = asObject(mesh);
    object.rotation.x = -Math.PI / 2;
    return mesh;
  }

  union(parts: Handle[]): Handle {
    const group = new THREE.Group();
    for (const part of parts) {
      group.add(asObject(part));
    }
    this.group.add(group);
    return group;
  }

  cut(base: Handle, tools: Handle[]): Handle {
    const group = new THREE.Group();
    group.add(asObject(base));
    for (const tool of tools) {
      const object = asObject(tool);
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.material = this.materials.ghost;
        }
      });
      group.add(object);
    }
    this.group.add(group);
    return group;
  }

  finish(): PartVisual {
    return { root: this.group };
  }

  private mesh(geometry: THREE.BufferGeometry, at?: Vec3): Handle {
    const material = this.materials[this.role];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    place(mesh, at);
    this.group.add(mesh);
    return mesh;
  }
}

/** Edge rounding that suits a part of this thickness. */
function softRadius(thickness: number): number {
  return Math.min(1.1, thickness * 0.34);
}

/** Sides for a round part: small pins need far fewer than a wheel to look round. */
function roundSegments(radius: number): number {
  if (radius < 2.5) return 16;
  if (radius < 6) return 24;
  return radius < 12 ? 36 : 48;
}

/** A quarter-circle of profile points, starting at angle `from`. Small corners take fewer points. */
function corner(cx: number, cy: number, r: number, from: number): THREE.Vector2[] {
  const steps = r > 0.8 ? 3 : 2;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + (i / steps) * (Math.PI / 2);
    return new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });
}

/** Extrudes a shape with rounded edges that stay inside its outline and depth. */
function softExtrude(shape: THREE.Shape, depth: number, soft: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - soft * 2,
    bevelEnabled: true,
    bevelThickness: soft,
    bevelSize: soft,
    bevelOffset: -soft,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geometry.translate(0, 0, -depth / 2 + soft);
  return geometry;
}

/** Shares normals across gentle edges, so a curved panel reads as one surface. */
function smooth(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  return toCreasedNormals(mergeVertices(geometry, 0.01), 0.9);
}

export function collectVertices(root: THREE.Object3D): number[] {
  const values: number[] = [];
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const pos = child.geometry.getAttribute('position');
    if (!pos) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      child.localToWorld(v);
      values.push(v.x, v.y, v.z);
    }
  });
  return values;
}
