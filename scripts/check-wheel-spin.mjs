#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { projectRoad } from '../src/engine/road.ts';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const CONTACT_MM = 0.1;
const HUB_MM = 0.1;

function fail(message) {
  throw new Error(message);
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (existsSync('/usr/local/bin/google-chrome')) return '/usr/local/bin/google-chrome';
  if (existsSync('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  fail('google-chrome is missing');
}

async function waitForUrl(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* preview still starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  fail(`preview did not start at ${url}`);
}

async function ensurePreview() {
  try {
    const res = await fetch(BASE);
    if (res.ok) return null;
  } catch {
    /* start local preview */
  }
  const dist = new URL('../dist/index.html', import.meta.url);
  if (!existsSync(dist)) {
    const built = spawnSync('npm', ['run', 'build'], {
      cwd: new URL('..', import.meta.url),
      stdio: 'inherit',
    });
    if (built.status !== 0) fail('npm run build failed before wheel-spin check');
  }
  const child = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    cwd: new URL('..', import.meta.url),
  });
  await waitForUrl(BASE);
  return child;
}

function tireBottom(vertices) {
  if (!vertices.length) fail('wheel mesh has no vertices');
  let minY = Number.POSITIVE_INFINITY;
  let x = 0;
  let z = 0;
  for (const point of vertices) {
    minY = Math.min(minY, point.y);
    x += point.x;
    z += point.z;
  }
  return { bottomY: minY, x: x / vertices.length, z: z / vertices.length };
}

const preview = await ensurePreview();
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  const report = await page.evaluate(async () => {
    const kit = window.__KIT__;
    kit.instantBuild();
    kit.enterDrive();
    kit.frameDriveAt(60);
    kit.setDriveInput(1, 0);
    const radius = kit.getState().p.wheelRadius ?? 18;
    const turn = Math.PI * 2 * radius;
    const startTravel = kit.getPose().travel;
    const wheels = ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'];
    const hubs = ['hub-fl', 'hub-fr', 'hub-rl', 'hub-rr'];
    const samples = [];
    const deadline = performance.now() + 12000;
    while (performance.now() < deadline) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const pose = kit.getPose();
      samples.push({
        travel: pose.travel - startTravel,
        hop: kit.getKart().hopMm,
        pitch: pose.pitch,
        wheels: wheels.map((id) => ({
          id,
          vertices: kit.wheelWorldVertices(id),
          world: kit.partWorldPoint(id),
        })),
        hubs: hubs.map((id) => ({ id, world: kit.partWorldPoint(id) })),
      });
      if (pose.travel - startTravel >= turn) break;
    }
    kit.setDriveInput(0, 0);
    return { radius, turn, samples };
  });

  if (report.samples.length < 4) fail(`too few wheel-spin samples ${report.samples.length}`);
  const last = report.samples[report.samples.length - 1];
  if (last.travel < report.turn - 1) fail(`wheel did not complete a turn: travel ${last.travel} need ${report.turn}`);

  let maxGap = 0;
  let maxHub = 0;
  for (const sample of report.samples) {
    if (sample.hop !== 0) fail(`unexpected hop during straight spin ${sample.hop}`);
    if (sample.pitch !== 0) fail(`body pitch changed during straight spin ${sample.pitch}`);
    for (let i = 0; i < sample.wheels.length; i += 1) {
      const wheel = sample.wheels[i];
      const hub = sample.hubs[i];
      const tire = tireBottom(wheel.vertices);
      const road = projectRoad(tire.x, tire.z).height;
      const gap = Math.abs(tire.bottomY - road);
      maxGap = Math.max(maxGap, gap);
      if (gap > CONTACT_MM) fail(`${wheel.id} tire bottom gap ${gap} mm`);
      if (!wheel.world || !hub?.world) fail(`missing world point for ${wheel.id}`);
      const hubGap = Math.hypot(wheel.world.x - hub.world.x, wheel.world.y - hub.world.y, wheel.world.z - hub.world.z);
      maxHub = Math.max(maxHub, hubGap);
      if (hubGap > HUB_MM) fail(`${wheel.id} left ${hub.id} by ${hubGap} mm`);
    }
  }

  console.log(
    `wheel-spin contact passed  samples ${report.samples.length}  maxGap ${maxGap.toFixed(4)} mm  maxHub ${maxHub.toFixed(4)} mm  travel ${last.travel.toFixed(1)}`,
  );
} finally {
  await browser.close();
  if (preview) preview.kill('SIGTERM');
}
