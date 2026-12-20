import { PARTS } from '../../registry/parts';
import { BUILDS } from '../../registry/builds';
import { PORT_KINDS, portsMate } from './mates';
import { partById } from './parts-lookup';
import type { AssemblyBuild, Mate, PartInstance, PortKind } from './types';

const KEBAB = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

export { partById, requirePart } from './parts-lookup';

export function buildById(id: string): AssemblyBuild | undefined {
  return BUILDS.find((build) => build.id === id);
}

export function requireBuild(id: string): AssemblyBuild {
  const build = buildById(id);
  if (!build) throw new Error(`Unknown build ${id}`);
  return build;
}

export function instanceById(build: AssemblyBuild, id: string): PartInstance | undefined {
  return build.parts.find((part) => part.id === id);
}

export function validateMate(build: AssemblyBuild, mate: Mate): string | null {
  const fromInst = instanceById(build, mate.from.instance);
  const toInst = instanceById(build, mate.to.instance);
  if (!fromInst) return `Mate references missing instance ${mate.from.instance}`;
  if (!toInst) return `Mate references missing instance ${mate.to.instance}`;
  const fromPart = partById(fromInst.part);
  const toPart = partById(toInst.part);
  if (!fromPart) return `Instance ${fromInst.id} references unknown part ${fromInst.part}`;
  if (!toPart) return `Instance ${toInst.id} references unknown part ${toInst.part}`;
  const fromPort = fromPart.ports.find((port) => port.id === mate.from.port);
  const toPort = toPart.ports.find((port) => port.id === mate.to.port);
  if (!fromPort) return `${fromInst.id} has no port ${mate.from.port}`;
  if (!toPort) return `${toInst.id} has no port ${mate.to.port}`;
  if (!portsMate(fromPort.kind, toPort.kind)) {
    return `Illegal mate ${fromPort.kind} ↔ ${toPort.kind} (${fromInst.id}.${fromPort.id} to ${toInst.id}.${toPort.id})`;
  }
  return null;
}

export function validateRegistry(): string[] {
  const errors: string[] = [];
  const partIds = new Set<string>();
  for (const part of PARTS) {
    if (!KEBAB.test(part.id)) errors.push(`Part id ${part.id} is not kebab-case`);
    if (partIds.has(part.id)) errors.push(`Duplicate part id ${part.id}`);
    partIds.add(part.id);
    for (const spec of Object.values(part.params)) {
      if (!(spec.min <= spec.default && spec.default <= spec.max)) {
        errors.push(`${part.id}.${spec.key} default is outside bounds`);
      }
      if (!(spec.step > 0)) errors.push(`${part.id}.${spec.key} step must be > 0`);
    }
    const portIds = new Set<string>();
    for (const port of part.ports) {
      if (portIds.has(port.id)) errors.push(`${part.id} duplicate port ${port.id}`);
      portIds.add(port.id);
      if (!PORT_KINDS.includes(port.kind as PortKind)) {
        errors.push(`${part.id}.${port.id} has invalid kind ${port.kind}`);
      }
    }
  }

  const buildIds = new Set<string>();
  for (const build of BUILDS) {
    if (!KEBAB.test(build.id)) errors.push(`Build id ${build.id} is not kebab-case`);
    if (buildIds.has(build.id)) errors.push(`Duplicate build id ${build.id}`);
    buildIds.add(build.id);
    for (const spec of build.buildParams) {
      if (!(spec.min <= spec.default && spec.default <= spec.max)) {
        errors.push(`${build.id}.${spec.key} default is outside bounds`);
      }
      if (!(spec.step > 0)) errors.push(`${build.id}.${spec.key} step must be > 0`);
    }
    const instanceIds = new Set<string>();
    for (const inst of build.parts) {
      if (instanceIds.has(inst.id)) errors.push(`Duplicate instance ${inst.id}`);
      instanceIds.add(inst.id);
      if (!partById(inst.part)) errors.push(`Instance ${inst.id} references unknown part ${inst.part}`);
    }
    for (const mate of build.mates) {
      const mateError = validateMate(build, mate);
      if (mateError) errors.push(mateError);
    }
    for (const step of build.assemblySteps) {
      for (const id of step.add) {
        if (!instanceIds.has(id)) errors.push(`Step ${step.n} adds unknown instance ${id}`);
      }
    }
  }
  return errors;
}
