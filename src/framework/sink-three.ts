import * as THREE from 'three';
import type { GeometrySink, Handle, Mm, PartVisual, Vec3 } from './types';
import { PALETTE } from '../view/palette';

export type MaterialRole =
  | 'structure'
  | 'wheel'
  | 'hub'
  | 'metal'
  | 'steering'
  | 'clip'
  | 'axle'
  | 'ghost'
  | 'bore'
  | 'recess';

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
    this.materials = {
      structure: new THREE.MeshStandardMaterial({
        color: PALETTE.birch,
        roughness: 0.72,
        metalness: 0,
      }),
      wheel: new THREE.MeshStandardMaterial({
        color: PALETTE.tire,
        roughness: 0.88,
        metalness: 0,
      }),
      hub: new THREE.MeshStandardMaterial({
        color: PALETTE.brassSatin,
        roughness: 0.35,
        metalness: 0.65,
      }),
      metal: new THREE.MeshStandardMaterial({
        color: PALETTE.brassSatin,
        roughness: 0.35,
        metalness: 0.65,
      }),
      steering: new THREE.MeshStandardMaterial({
        color: PALETTE.brassSatin,
        roughness: 0.35,
        metalness: 0.65,
      }),
      clip: new THREE.MeshStandardMaterial({
        color: PALETTE.brassSatin,
        roughness: 0.35,
        metalness: 0.65,
      }),
      axle: new THREE.MeshStandardMaterial({
        color: PALETTE.brassSatin,
        roughness: 0.35,
        metalness: 0.65,
      }),
      ghost: new THREE.MeshStandardMaterial({
        color: PALETTE.brass,
        roughness: 0.7,
        metalness: 0.04,
        transparent: true,
        opacity: 0.32,
      }),
      bore: new THREE.MeshStandardMaterial({
        color: PALETTE.shadow,
        roughness: 0.82,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
      recess: new THREE.MeshStandardMaterial({
        color: PALETTE.brassDeep,
        roughness: 0.42,
        metalness: 0.48,
      }),
    };
  }

  setRole(role: MaterialRole): void {
    this.role = role;
  }

  box(size: Vec3, at?: Vec3): Handle {
    const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
    return this.mesh(geometry, at);
  }

  cylinder(radius: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3, segments = 28): Handle {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
    const mesh = this.mesh(geometry, at);
    orientAxis(asObject(mesh), axis);
    return mesh;
  }

  tube(outerR: Mm, innerR: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3): Handle {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.max(0.2, innerR), 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
      curveSegments: 28,
    });
    geometry.translate(0, 0, -height / 2);
    const mesh = this.mesh(geometry, at);
    const object = asObject(mesh);
    if (axis === 'x') object.rotation.y = Math.PI / 2;
    if (axis === 'y') object.rotation.x = Math.PI / 2;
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
      bevelThickness: 0.7,
      bevelSize: 0.65,
      bevelSegments: 3,
      curveSegments: 18,
    });
    geometry.translate(0, 0, -depth / 2);
    return this.mesh(geometry);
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
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
    });
    geometry.translate(0, 0, -depth / 2);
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
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
    geometry.translate(0, 0, -depth / 2);
    const mesh = this.mesh(geometry, undefined, false);
    const object = asObject(mesh);
    object.rotation.x = -Math.PI / 2;
    object.add(plateOutlineEdges(outline, holes, depth));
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

  private mesh(geometry: THREE.BufferGeometry, at?: Vec3, edges = true): Handle {
    const material = this.materials[this.role];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    void edges;
    place(mesh, at);
    this.group.add(mesh);
    return mesh;
  }
}

function plateOutlineEdges(
  outline: readonly (readonly [number, number])[],
  holes: readonly { x: number; y: number; r: number }[],
  depth: number,
): THREE.LineSegments {
  const positions: number[] = [];
  const hz = depth / 2;
  const push = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    positions.push(ax, ay, az, bx, by, bz);
  };
  for (const z of [-hz, hz]) {
    for (let i = 0; i < outline.length; i += 1) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      if (!a || !b) continue;
      push(a[0], a[1], z, b[0], b[1], z);
    }
  }
  for (const point of outline) {
    push(point[0], point[1], -hz, point[0], point[1], hz);
  }
  for (const hole of holes) {
    for (const z of [-hz, hz]) {
      for (let i = 0; i < 36; i += 1) {
        const a0 = (i / 36) * Math.PI * 2;
        const a1 = ((i + 1) / 36) * Math.PI * 2;
        push(hole.x + Math.cos(a0) * hole.r, hole.y + Math.sin(a0) * hole.r, z, hole.x + Math.cos(a1) * hole.r, hole.y + Math.sin(a1) * hole.r, z);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: PALETTE.brass, transparent: true, opacity: 0.55 }));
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
