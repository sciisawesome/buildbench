import * as THREE from 'three';
import type { PartPrimitive } from '../../src/framework/types';
import { PALETTE } from '../../src/view/palette';
import {
  axleY,
  driveshaftSpan,
  frontSpringX,
  frontX,
  halfKingpin,
  rearSpringX,
  rearX,
  springBaseY,
  springPerchLocalY,
  springZ,
} from '../../src/engine/layout';

const SLATE = '#3B424A';
const ALUMINUM = '#B8BEC6';

function tag(handle: unknown, name: string): unknown {
  (handle as { name: string }).name = name;
  return handle;
}

function coilSpring(height: number, at: [number, number, number]): THREE.Group {
  const turns = 7;
  const steps = turns * 18;
  const radius = 1.72;
  const wire = 0.38;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, (t - 0.5) * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(curve, steps, wire, 8, false),
    new THREE.MeshStandardMaterial({ color: PALETTE.birch, roughness: 0.62, metalness: 0.04 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.name = 'coil';
  group.position.set(at[0], at[1], at[2]);
  group.add(mesh);
  return group;
}

function paint(handle: unknown, color: string, roughness: number, metalness: number): void {
  const root = handle as THREE.Object3D;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const source = child.material;
    if (!(source instanceof THREE.MeshStandardMaterial)) return;
    const mat = source.clone();
    mat.color.set(color);
    mat.roughness = roughness;
    mat.metalness = metalness;
    child.material = mat;
  });
}

const mount = {
  id: 'mount',
  kind: 'drive-anchor' as const,
  axis: [0, 1, 0] as const,
  position: () => [0, 0, 0] as const,
};

export const cradle: PartPrimitive = {
  id: 'car.cradle',
  name: 'Rear cradle and front bulkhead',
  category: 'structure',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'medium', notes: 'Cross-mounts that keep axle and steering loads from twisting the ladder frame.' },
  draw(_p, ctx, sink) {
    const b = ctx.build;
    const span = halfKingpin(b) * 2 + 6;
    const rear = sink.box([3.2, 3.4, span], [rearX(b), 2.2, 0]);
    const front = sink.box([3.2, 4.2, span - 4], [frontX(b) - 6, 2.6, 0]);
    const braceL = sink.box([frontX(b) - rearX(b) - 8, 1.3, 1.6], [0, 1.4, -halfKingpin(b)]);
    const braceR = sink.box([frontX(b) - rearX(b) - 8, 1.3, 1.6], [0, 1.4, halfKingpin(b)]);
    return { root: sink.union([rear, front, braceL, braceR]) };
  },
};

export const suspensionCorner: PartPrimitive = {
  id: 'car.suspension',
  name: 'Coil spring and arm',
  category: 'structure',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'light', notes: 'A trailing arm and coil spring that lets one wheel follow the road.' },
  draw(_p, ctx, sink) {
    const perchY = springPerchLocalY(ctx.build);
    const axleLocalY = axleY(ctx.build) - springBaseY(ctx.build);
    const coilBottom = 0.35;
    const coilTop = perchY + 0.2;
    const coilHeight = Math.max(8, coilTop - coilBottom);
    const arm = sink.box([22.4, 1.5, 3.2], [-4.8, 0.2, 0]);
    const seat = sink.cylinder(2.45, 1.3, 'y', [2.2, 0.55, 0]);
    const coil = coilSpring(coilHeight, [2.2, coilBottom + coilHeight / 2, 0]);
    const perch = sink.cylinder(2.7, 1.05, 'y', [2.2, perchY, 0]);
    const upright = sink.box([2.4, Math.max(2.2, axleLocalY - 0.2), 2.4], [-15, (axleLocalY + 0.2) / 2, 0]);
    const eye = sink.tube(3.35, 2.15, 2.4, 'z', [-15, axleLocalY, 0]);
    return { root: sink.union([arm, seat, coil, perch, upright, eye]) };
  },
};

export const suspensionPins: PartPrimitive = {
  id: 'car.susp-pins',
  name: 'Suspension mount pins',
  category: 'fastener',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'light', notes: 'Pins that lock each spring perch to the frame while the arm still pivots.' },
  draw(_p, ctx, sink) {
    const b = ctx.build;
    const pins = [
      [rearSpringX(b) + 2.2, 0.4, springZ(b, -1)],
      [rearSpringX(b) + 2.2, 0.4, springZ(b, 1)],
      [frontSpringX(b) - 2.2, 0.4, springZ(b, -1)],
      [frontSpringX(b) - 2.2, 0.4, springZ(b, 1)],
    ] as const;
    const meshes = pins.map(([x, y, z]) => sink.cylinder(0.7, 4.6, 'y', [x, y, z]));
    return { root: sink.union(meshes) };
  },
};

export const batteryPack: PartPrimitive = {
  id: 'car.battery',
  name: 'Compact battery pack',
  category: 'drive',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'medium', notes: 'A slate-aluminum cell block that stores the energy for the drive motor.' },
  draw(_p, _ctx, sink) {
    const caseMesh = sink.box([22, 4.2, 16], [0, 0, 0]);
    paint(caseMesh, SLATE, 0.62, 0.42);
    const ribA = sink.box([18, 0.5, 1.1], [0, 2.2, -4]);
    const ribB = sink.box([18, 0.5, 1.1], [0, 2.2, 0]);
    const ribC = sink.box([18, 0.5, 1.1], [0, 2.2, 4]);
    paint(ribA, ALUMINUM, 0.38, 0.62);
    paint(ribB, ALUMINUM, 0.38, 0.62);
    paint(ribC, ALUMINUM, 0.38, 0.62);
    return { root: sink.union([caseMesh, ribA, ribB, ribC]) };
  },
};

export const driveMotor: PartPrimitive = {
  id: 'car.motor',
  name: 'Electric drive motor',
  category: 'drive',
  params: {},
  ports: [mount],
  mechanical: { rotates: true, massHint: 'medium', notes: 'A compact motor that turns stored energy into shaft torque.' },
  draw(_p, _ctx, sink) {
    const body = sink.cylinder(4.6, 10, 'x', [2, 0, 0]);
    paint(body, SLATE, 0.5, 0.48);
    const bell = sink.cylinder(3.2, 2.2, 'x', [-4.2, 0, 0]);
    paint(bell, ALUMINUM, 0.36, 0.6);
    const shaftMesh = sink.cylinder(1.05, 8, 'x', [0, 0, 0]);
    paint(shaftMesh, ALUMINUM, 0.32, 0.7);
    const pivot = new THREE.Group();
    pivot.name = 'motor-shaft';
    pivot.position.set(-8.2, 0, 0);
    pivot.add(shaftMesh as THREE.Object3D);
    const root = sink.union([body, bell, pivot]);
    return { root };
  },
};

export const driveshaft: PartPrimitive = {
  id: 'car.driveshaft',
  name: 'Driveshaft',
  category: 'axle',
  params: {},
  ports: [mount],
  mechanical: { rotates: true, massHint: 'light', notes: 'A rigid shaft that carries motor torque back to the differential.' },
  draw(_p, ctx, sink) {
    const span = driveshaftSpan(ctx.build);
    const shaft = tag(sink.cylinder(1.05, span.length, 'x'), 'driveshaft-shaft');
    paint(shaft, ALUMINUM, 0.34, 0.66);
    const frontCoupling = sink.cylinder(1.9, 2.4, 'x', [span.length / 2 - 0.4, 0, 0]);
    paint(frontCoupling, SLATE, 0.48, 0.4);
    const rearCoupling = sink.cylinder(2.3, 2.6, 'x', [-span.length / 2 + 0.5, 0, 0]);
    paint(rearCoupling, SLATE, 0.48, 0.4);
    return { root: sink.union([shaft, frontCoupling, rearCoupling]) };
  },
};

export const axleBearings: PartPrimitive = {
  id: 'car.bearings',
  name: 'Axle bearings and collars',
  category: 'fastener',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'light', notes: 'Collars and bearings that let the rear axle spin under load.' },
  draw(_p, ctx, sink) {
    const z = halfKingpin(ctx.build);
    const left = sink.tube(3.4, 2.15, 2.4, 'z', [0, 0, -z]);
    const right = sink.tube(3.4, 2.15, 2.4, 'z', [0, 0, z]);
    paint(left, ALUMINUM, 0.36, 0.58);
    paint(right, ALUMINUM, 0.36, 0.58);
    return { root: sink.union([left, right]) };
  },
};

export const brakeRotor: PartPrimitive = {
  id: 'car.rotor',
  name: 'Brake rotor',
  category: 'wheel',
  params: {},
  ports: [mount],
  mechanical: { rotates: true, massHint: 'light', notes: 'A machined disc on the hub that the caliper can grip.' },
  draw(_p, _ctx, sink) {
    const disc = tag(sink.cylinder(10.5, 0.8, 'z', [0, 0, 0]), 'rotor-disc');
    paint(disc, ALUMINUM, 0.42, 0.58);
    const hat = sink.cylinder(3.2, 1.4, 'z', [0, 0, 0.6]);
    paint(hat, ALUMINUM, 0.4, 0.55);
    return { root: sink.union([disc, hat]) };
  },
};

export const brakeCaliper: PartPrimitive = {
  id: 'car.caliper',
  name: 'Brake caliper',
  category: 'structure',
  params: {},
  ports: [mount],
  mechanical: { massHint: 'light', notes: 'A slate-anodized caliper that clamps inward on the rotor when you brake.' },
  draw(_p, _ctx, sink) {
    const body = sink.box([3.4, 7.2, 3.2], [0, 6.2, 0]);
    paint(body, SLATE, 0.58, 0.36);
    const bridge = sink.box([8.2, 2.2, 2.6], [0, 9.2, 0]);
    paint(bridge, SLATE, 0.58, 0.36);
    const pad = tag(sink.box([1.15, 4.4, 2.2], [2.4, 6.2, 0.2]), 'caliper-pad');
    paint(pad, SLATE, 0.72, 0.22);
    return { root: sink.union([body, bridge, pad]) };
  },
};

export const hubcap: PartPrimitive = {
  id: 'car.hubcap',
  name: 'Brushed-brass hubcap',
  category: 'wheel',
  params: {},
  ports: [mount],
  mechanical: { rotates: true, massHint: 'light', notes: 'A brushed-brass cap that locks the wheel onto its axle.' },
  draw(_p, _ctx, sink) {
    const cap = sink.cylinder(4.4, 1.3, 'z', [0, 0, 6.2]);
    const ring = sink.tube(4.8, 3.6, 0.6, 'z', [0, 0, 5.6]);
    return { root: sink.union([cap, ring]) };
  },
};
