import { requirePart } from '../framework/parts-lookup';
import type {
  AssemblyBuild,
  ParamValues,
  PartInstance,
  Port,
  Quat,
  SolvedAssembly,
  Vec3,
} from '../framework/types';
import {
  KINGPIN_RADIUS,
  axleY,
  chassisCenterY,
  frontSpringX,
  frontX,
  halfKingpin,
  halfTrack,
  rearSpringX,
  springBaseY,
  springZ,
  COLUMN_TILT,
  chassisDeckTop,
  columnBase,
  columnTip,
  rackBodyY,
  rackRestX,
  rearX,
  steerJointY,
  steerPinionRest,
} from './layout';
import { add, quatFromAxisAngle, quatIdentity, quatMul, quatRotate } from './math';
import { RACK_HALF } from './layout';

function mirrorZ(v: Vec3, mirror?: 'z'): Vec3 {
  return mirror === 'z' ? [v[0], v[1], -v[2]] : v;
}

function mirrorAxis(v: Vec3, mirror?: 'z'): Vec3 {
  return mirror === 'z' ? [v[0], v[1], -v[2]] : v;
}

export function instanceParams(inst: PartInstance, build: ParamValues): ParamValues {
  const part = requirePart(inst.part);
  const values: Record<string, number> = { ...build };
  for (const spec of Object.values(part.params)) {
    values[spec.key] = inst.params?.[spec.key] ?? spec.default;
  }
  if (inst.params) {
    for (const [key, value] of Object.entries(inst.params)) values[key] = value;
  }
  return values;
}

export function portWorld(
  inst: PartInstance,
  port: Port,
  pose: { position: Vec3; rotation: Quat },
  build: ParamValues,
): { position: Vec3; axis: Vec3 } {
  const local = mirrorZ(port.position(instanceParams(inst, build), build), inst.mirror);
  const axis = mirrorAxis(port.axis, inst.mirror);
  return {
    position: add(pose.position, quatRotate(pose.rotation, local)),
    axis: quatRotate(pose.rotation, axis),
  };
}

function pose(position: Vec3, rotation: Quat = quatIdentity()): { position: Vec3; rotation: Quat } {
  return { position, rotation };
}

export function restPose(instanceId: string, b: ParamValues): { position: Vec3; rotation: Quat } {
  const y = axleY(b);
  const chassisY = chassisCenterY(b);
  const rx = rearX(b);
  const fx = frontX(b);
  const ht = halfTrack(b);
  const hk = halfKingpin(b);
  switch (instanceId) {
    case 'chassis':
      return pose([0, chassisY, 0]);
    case 'rear-axle':
      return pose([rx, y, 0]);
    case 'wheel-rl':
      return pose([rx, y, -ht]);
    case 'wheel-rr':
      return pose([rx, y, ht]);
    case 'knuckle-l':
      return pose([fx, y, -hk]);
    case 'knuckle-r':
      return pose([fx, y, hk]);
    case 'kingpin-l':
      return pose([fx, y, -hk]);
    case 'kingpin-r':
      return pose([fx, y, hk]);
    case 'wheel-fl':
      return pose([fx, y, -ht]);
    case 'wheel-fr':
      return pose([fx, y, ht]);
    case 'rack':
      return pose([rackRestX(b), rackBodyY(b), 0]);
    case 'link-l':
      return pose([(rackRestX(b) + fx - 11) / 2, steerJointY(b), (-RACK_HALF + -hk) / 2]);
    case 'link-r':
      return pose([(rackRestX(b) + fx - 11) / 2, steerJointY(b), (RACK_HALF + hk) / 2]);
    case 'caps':
      return pose([rackRestX(b), rackBodyY(b), 0]);
    case 'pins':
      return pose([rackRestX(b), rackBodyY(b) + 1.4, 0]);
    case 'column':
      return pose(columnBase(b), quatFromAxisAngle([0, 0, 1], COLUMN_TILT));
    case 'body':
      return pose([0, chassisY + 2, 0]);
    case 'steer-wheel':
      return pose(columnTip(b), quatFromAxisAngle([0, 0, 1], COLUMN_TILT));
    case 'seat':
      return pose([-8, chassisDeckTop(b) + 1.2 - 0.5, 0]);
    case 'cradle':
      return pose([0, chassisY, 0]);
    case 'susp-pins':
      return pose([0, springBaseY(b), 0]);
    case 'susp-rl':
      return pose([rearSpringX(b), springBaseY(b), springZ(b, -1)]);
    case 'susp-rr':
      return pose([rearSpringX(b), springBaseY(b), springZ(b, 1)]);
    case 'susp-fl':
      return pose([frontSpringX(b), springBaseY(b), springZ(b, -1)]);
    case 'susp-fr':
      return pose([frontSpringX(b), springBaseY(b), springZ(b, 1)]);
    case 'battery':
      return pose([6, chassisDeckTop(b) + 2.1 - 0.3, 0]);
    case 'motor':
      return pose([-16, axleY(b), 0]);
    case 'driveshaft': {
      const mid = (-16 + rearX(b)) / 2;
      return pose([mid, axleY(b), 0]);
    }
    case 'bearings':
      return pose([rearX(b), y, 0]);
    case 'rotor-fl':
    case 'caliper-fl':
    case 'hub-fl':
      return pose([fx, y, -ht]);
    case 'rotor-fr':
    case 'caliper-fr':
    case 'hub-fr':
      return pose([fx, y, ht]);
    case 'rotor-rl':
    case 'caliper-rl':
    case 'hub-rl':
      return pose([rx, y, -ht]);
    case 'rotor-rr':
    case 'caliper-rr':
    case 'hub-rr':
      return pose([rx, y, ht]);
    case 'steer-pinion': {
      const at = steerPinionRest(b);
      return pose(at);
    }
    default:
      return pose([0, y, 0]);
  }
}

export function solveAssembly(build: AssemblyBuild, params: ParamValues): SolvedAssembly {
  const poses: SolvedAssembly['poses'] = {};
  const ports: SolvedAssembly['ports'] = {};

  for (const inst of build.parts) {
    poses[inst.id] = restPose(inst.id, params);
  }

  for (const inst of build.parts) {
    const part = requirePart(inst.part);
    const instPose = poses[inst.id];
    if (!instPose) continue;
    const bag: SolvedAssembly['ports'][string] = {};
    for (const port of part.ports) {
      const world = portWorld(inst, port, instPose, params);
      bag[port.id] = { ...world, kind: port.kind };
    }
    ports[inst.id] = bag;
  }

  return { poses, ports };
}

export function visibleInstances(build: AssemblyBuild, step: number, installed?: readonly string[]): Set<string> {
  if (installed) return new Set(installed);
  const visible = new Set<string>();
  for (const item of build.assemblySteps) {
    if (item.n <= step) {
      for (const id of item.add) visible.add(id);
    }
  }
  if (step >= build.parts.length) {
    for (const inst of build.parts) visible.add(inst.id);
  }
  return visible;
}

export function newInStep(build: AssemblyBuild, step: number): Set<string> {
  const found = build.assemblySteps.find((item) => item.n === step);
  return new Set(found?.add ?? []);
}

export function mirrorQuat(mirror?: 'z'): Quat {
  return mirror === 'z' ? quatMul(quatFromAxisAngle([0, 1, 0], Math.PI), quatIdentity()) : quatIdentity();
}

export { KINGPIN_RADIUS };
