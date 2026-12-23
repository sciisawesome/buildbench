import * as THREE from 'three';
import { PARTS } from '../registry/parts';
import { BUILDS } from '../registry/builds';
import { car01 } from '../registry/builds/car-01/build';
import { validateRegistry } from '../src/framework/registry';
import { ThreeSink, collectVertices } from '../src/framework/sink-three';
import { DEFAULT_CLEARANCE } from '../src/framework/types';
import { defaultBuildParams } from '../src/engine/layout';
import { solveMotion } from '../src/engine/motion';
import { CAR_LESSON } from '../registry/builds/car-01/lesson';
import { ALL_INSTANCE_IDS } from '../src/engine/build-flow';

const FORBIDDEN = [/Tokyo Craft Studio/i, /Multi Potato Studio/i, /\/workspace\//, /\/Users\//, /\/home\//, /MPH-0[0-9]/];

function fail(message: string): never {
  console.error(`verify:kits failed: ${message}`);
  process.exit(1);
}

function publicCopy(text: string, path: string): void {
  for (const rule of FORBIDDEN) {
    if (rule.test(text)) fail(`${path} contains forbidden public copy`);
  }
}

const registryErrors = validateRegistry();
if (registryErrors.length) fail(registryErrors.join('\n'));

const params = defaultBuildParams();
const variants: Array<Record<string, number>> = [params];
for (const spec of car01.buildParams) {
  variants.push({ ...params, [spec.key]: spec.min });
  variants.push({ ...params, [spec.key]: spec.max });
}

for (const part of PARTS) {
  publicCopy(`${part.name} ${part.mechanical.notes ?? ''}`, part.id);
  for (const variant of variants) {
    const sink = new ThreeSink();
    const visual = part.draw({}, { build: variant, clearance: variant.axleClearance ?? DEFAULT_CLEARANCE }, sink);
    const root = visual.root as THREE.Object3D;
    const verts = collectVertices(root);
    if (verts.length < 9) fail(`${part.id} drew an empty mesh`);
    if (verts.some((value) => !Number.isFinite(value))) fail(`${part.id} drew a non-finite vertex`);
  }
}

for (const build of BUILDS) {
  publicCopy(build.title, build.id);
  for (const step of build.assemblySteps) {
    publicCopy(`${step.title} ${step.instruction} ${step.tryThis ?? ''} ${step.takeaway}`, `${build.id}.step${step.n}`);
  }
}

for (const step of CAR_LESSON) {
  publicCopy(`${step.title} ${step.instruction} ${step.takeaway} ${step.caption}`, `lesson.${step.n}`);
  if (!step.caption || !step.caption.trim()) fail(`lesson.${step.n} is missing a caption`);
  const sentences = (step.caption.match(/[.!?]/g) ?? []).length;
  if (sentences !== (step.n === 22 ? 2 : 1)) fail(`lesson.${step.n} caption must be ${step.n === 22 ? 'two sentences' : 'one sentence'}`);
}

const reference = solveMotion(car01, params, { rollDistance: 0, steerInput: 20 });
const expected = 90 / Math.tan((20 * Math.PI) / 180);
if (Math.abs(reference.readouts.turnRadiusMm - expected) > 0.5) {
  fail(`turn radius ${reference.readouts.turnRadiusMm} != ${expected}`);
}

for (const steer of [-30, -10, 0, 10, 30]) {
  for (const roll of [0, 250, 600]) {
    const motion = solveMotion(car01, params, { rollDistance: roll, steerInput: steer });
    for (const [key, value] of Object.entries(motion.readouts)) {
      if (key === 'turnRadiusMm' && value === Number.POSITIVE_INFINITY) continue;
      if (!Number.isFinite(value)) fail(`non-finite readout ${key}`);
    }
  }
}

if (car01.parts.length !== 41) fail(`expected 41 instances, got ${car01.parts.length}`);
if (ALL_INSTANCE_IDS.length !== 41) fail(`expected 41 instance ids, got ${ALL_INSTANCE_IDS.length}`);
if (PARTS.length !== 24) fail(`expected 24 part definitions, got ${PARTS.length}`);
if (car01.assemblySteps.length !== 22) fail('expected 22 assembly steps');
if (ALL_INSTANCE_IDS[ALL_INSTANCE_IDS.length - 1] !== 'hub-rr') fail('hubcaps must snap on last');
if (ALL_INSTANCE_IDS.indexOf('seat') > ALL_INSTANCE_IDS.indexOf('body')) fail('seat must mount before the body');
if (ALL_INSTANCE_IDS.indexOf('wheel-fl') < ALL_INSTANCE_IDS.indexOf('body')) fail('wheels must follow the body');
if (ALL_INSTANCE_IDS.indexOf('hub-fl') < ALL_INSTANCE_IDS.indexOf('wheel-fr')) fail('hubcaps follow the tires');

console.log('verify:kits passed');
