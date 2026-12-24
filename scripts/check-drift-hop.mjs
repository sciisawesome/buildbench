#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { projectRoad } from '../src/engine/road.ts';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const RISE_MM = 0.5;
const WHEELS = ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'];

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

function rebuildDist() {
  const built = spawnSync('npm', ['run', 'build'], {
    cwd: new URL('..', import.meta.url),
    stdio: 'inherit',
  });
  if (built.status !== 0) fail('npm run build failed before drift-hop check');
}

async function ensurePreview() {
  try {
    const res = await fetch(BASE);
    if (res.ok) return null;
  } catch {
    /* start local preview */
  }
  if (!existsSync(new URL('../dist/index.html', import.meta.url))) rebuildDist();
  const child = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    cwd: new URL('..', import.meta.url),
  });
  await waitForUrl(BASE);
  return child;
}

function rideAboveRoad(point) {
  if (!point) fail('missing world point');
  return point.y - projectRoad(point.x, point.z).height;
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
  await page.evaluate((wheels) => {
    const kit = window.__KIT__;
    kit.instantBuild();
    kit.enterDrive();
    kit.frameDriveAt(60);
    const tireBottom = (id) => {
      const vertices = kit.wheelWorldVertices(id);
      if (!vertices.length) return null;
      let minY = Number.POSITIVE_INFINITY;
      let x = 0;
      let z = 0;
      for (const point of vertices) {
        minY = Math.min(minY, point.y);
        x += point.x;
        z += point.z;
      }
      return { bottomY: minY, x: x / vertices.length, z: z / vertices.length };
    };
    window.__DRIFT_HOP__ = { recording: false, samples: [] };
    const snap = () => ({
      hopMm: kit.getKart().hopMm,
      landPulse: kit.getKart().landPulse,
      drifting: kit.getKart().drifting,
      slip: kit.getKart().slip,
      poseY: kit.getPose().y,
      poseX: kit.getPose().x,
      poseZ: kit.getPose().z,
      body: kit.partWorldPoint('body'),
      chassis: kit.partWorldPoint('chassis'),
      wheels: wheels.map((id) => ({
        id,
        world: kit.partWorldPoint(id),
        tire: tireBottom(id),
      })),
    });
    const tick = () => {
      if (window.__DRIFT_HOP__.recording) window.__DRIFT_HOP__.samples.push(snap());
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, WHEELS);

  await page.keyboard.down('w');
  await page.waitForFunction(() => window.__KIT__.getPose().speed > 20, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.__DRIFT_HOP__.samples = [];
    window.__DRIFT_HOP__.recording = true;
  });
  await page.waitForTimeout(700);
  await page.waitForFunction(() => window.__DRIFT_HOP__.samples.length >= 3, null, { timeout: 4000 });
  const beforeCount = await page.evaluate(() => window.__DRIFT_HOP__.samples.length);
  await page.keyboard.down(' ');
  await page.keyboard.down('d');
  await page.waitForTimeout(900);
  await page.waitForFunction((split) => window.__DRIFT_HOP__.samples.length >= split + 3, beforeCount, { timeout: 4000 });
  const report = await page.evaluate((split) => {
    window.__DRIFT_HOP__.recording = false;
    return {
      before: window.__DRIFT_HOP__.samples.slice(0, split),
      after: window.__DRIFT_HOP__.samples.slice(split),
    };
  }, beforeCount);
  await page.keyboard.up(' ');
  await page.keyboard.up('d');
  await page.keyboard.up('w');

  if (report.before.length < 3) fail(`too few drive samples ${report.before.length}`);
  if (report.after.length < 3) fail(`too few Space samples ${report.after.length}`);
  if (report.after.some((frame) => frame.drifting)) fail('Space started a drift');
  if (report.after.some((frame) => Math.abs(frame.slip) > 0.02)) fail('drift slide started');

  const baselineBody = Math.max(...report.before.map((frame) => rideAboveRoad(frame.body)));
  const baselineChassis = Math.max(...report.before.map((frame) => rideAboveRoad(frame.chassis)));
  const baselineTires = Object.fromEntries(WHEELS.map((id) => {
    const rides = report.before.map((frame) => {
      const wheel = frame.wheels.find((item) => item.id === id);
      if (!wheel?.tire) fail(`missing tire sample for ${id}`);
      return wheel.tire.bottomY - projectRoad(wheel.tire.x, wheel.tire.z).height;
    });
    return [id, Math.max(...rides)];
  }));
  const baselineCenters = Object.fromEntries(WHEELS.map((id) => {
    const rides = report.before.map((frame) => {
      const wheel = frame.wheels.find((item) => item.id === id);
      return rideAboveRoad(wheel.world);
    });
    return [id, Math.max(...rides)];
  }));

  let maxBodyRise = 0;
  let maxChassisRise = 0;
  let maxTireRise = 0;
  let maxCenterRise = 0;
  let maxHop = 0;
  let maxLand = 0;
  for (const frame of report.after) {
    maxHop = Math.max(maxHop, frame.hopMm);
    maxLand = Math.max(maxLand, frame.landPulse);
    if (frame.hopMm !== 0) fail(`hopMm rose to ${frame.hopMm}`);
    if (frame.landPulse !== 0) fail(`landing squash fired ${frame.landPulse}`);
    const bodyRise = rideAboveRoad(frame.body) - baselineBody;
    const chassisRise = rideAboveRoad(frame.chassis) - baselineChassis;
    maxBodyRise = Math.max(maxBodyRise, bodyRise);
    maxChassisRise = Math.max(maxChassisRise, chassisRise);
    if (bodyRise > RISE_MM) fail(`body rose ${bodyRise.toFixed(3)} mm when Space was pressed`);
    if (chassisRise > RISE_MM) fail(`chassis rose ${chassisRise.toFixed(3)} mm when Space was pressed`);
    for (const wheel of frame.wheels) {
      if (!wheel.tire) fail(`missing tire sample for ${wheel.id}`);
      const tireRise = (wheel.tire.bottomY - projectRoad(wheel.tire.x, wheel.tire.z).height) - baselineTires[wheel.id];
      const centerRise = rideAboveRoad(wheel.world) - baselineCenters[wheel.id];
      maxTireRise = Math.max(maxTireRise, tireRise);
      maxCenterRise = Math.max(maxCenterRise, centerRise);
      if (tireRise > RISE_MM) fail(`${wheel.id} tire rose ${tireRise.toFixed(3)} mm when Space was pressed`);
      if (centerRise > RISE_MM) fail(`${wheel.id} rose ${centerRise.toFixed(3)} mm when Space was pressed`);
    }
  }

  console.log(
    `drift-hop check passed  bodyRise ${maxBodyRise.toFixed(3)} mm  chassisRise ${maxChassisRise.toFixed(3)} mm  tireRise ${maxTireRise.toFixed(3)} mm  wheelCenterRise ${maxCenterRise.toFixed(3)} mm  hopMm ${maxHop}  landPulse ${maxLand}  samples ${report.after.length}`,
  );
} finally {
  await browser.close();
  if (preview) preview.kill('SIGTERM');
}
