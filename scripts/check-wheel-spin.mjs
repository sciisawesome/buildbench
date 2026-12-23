#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';

function fail(message) {
  throw new Error(message);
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
  if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
    fail('dist/ is missing; run npm run build first');
  }
  const child = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    cwd: new URL('..', import.meta.url),
  });
  await waitForUrl(BASE);
  return child;
}

const preview = await ensurePreview();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/local/bin/google-chrome',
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
    const samples = [];
    const deadline = performance.now() + 12000;
    while (performance.now() < deadline) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const contact = kit.roadContact();
      const pose = kit.getPose();
      samples.push({
        travel: pose.travel - startTravel,
        spin: kit.getWheelSpinZ('wheel-fl'),
        hop: kit.getKart().hopMm,
        pitch: pose.pitch,
        contact,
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
  for (const sample of report.samples) {
    if (sample.hop !== 0) fail(`unexpected hop during straight spin ${sample.hop}`);
    if (sample.pitch !== 0) fail(`body pitch changed during straight spin ${sample.pitch}`);
    for (const wheel of sample.contact) {
      const gap = Math.abs(wheel.wheelBottomY - wheel.roadTopY);
      maxGap = Math.max(maxGap, gap);
      if (gap > 0.1) fail(`${wheel.id} tire bottom gap ${gap} mm`);
    }
  }

  const hubs = await page.evaluate(() => {
    const kit = window.__KIT__;
    const pairs = [
      ['wheel-fl', 'hub-fl'],
      ['wheel-fr', 'hub-fr'],
      ['wheel-rl', 'hub-rl'],
      ['wheel-rr', 'hub-rr'],
    ];
    return pairs.map(([wheel, hub]) => ({
      wheel,
      hub,
      wheelPoint: kit.partScreenPoint(wheel),
      hubPoint: kit.partScreenPoint(hub),
    }));
  });
  for (const pair of hubs) {
    if (!pair.wheelPoint || !pair.hubPoint) fail(`missing hub alignment sample ${JSON.stringify(pair)}`);
    const dx = Math.abs(pair.wheelPoint.x - pair.hubPoint.x);
    const dy = Math.abs(pair.wheelPoint.y - pair.hubPoint.y);
    if (dx > 8 || dy > 8) fail(`${pair.wheel} left its hubcap dx=${dx} dy=${dy}`);
  }

  console.log(`wheel-spin contact passed  samples ${report.samples.length}  maxGap ${maxGap.toFixed(4)} mm  travel ${last.travel.toFixed(1)}`);
} finally {
  await browser.close();
  if (preview) preview.kill('SIGTERM');
}
