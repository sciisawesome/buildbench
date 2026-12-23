#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const OLD_TOP = 86;
const MAX_FRAMES = 2;

function fail(message) {
  throw new Error(message);
}

async function launch() {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/local/bin/google-chrome',
    args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
  });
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
    /* start a local preview */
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

async function boot(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  await page.evaluate(() => {
    window.__KIT__.instantBuild();
    window.__KIT__.enterDrive();
  });
  await page.waitForTimeout(350);
}

async function installProbe(page) {
  await page.evaluate(() => {
    const kit = window.__KIT__;
    window.__MEASURE__ = {
      t0: 0,
      kind: '',
      baseline: null,
      result: null,
      frames: 0,
      watching: false,
    };
    const snap = () => ({
      steer: kit.getSteerAngle(),
      speed: kit.getPose().speed,
    });
    const changed = (kind, base, now) => {
      if (kind === 'steer') return Math.abs(now.steer - base.steer) > 0.35;
      if (kind === 'gas') return now.speed > base.speed + 0.12;
      if (kind === 'brake') return now.speed < base.speed - 0.35;
      return false;
    };
    const tick = () => {
      const probe = window.__MEASURE__;
      if (probe.watching && probe.baseline && probe.t0 > 0 && !probe.result) {
        probe.frames += 1;
        const sample = snap();
        if (changed(probe.kind, probe.baseline, sample)) {
          probe.result = {
            ms: performance.now() - probe.t0,
            frames: probe.frames,
            sample,
            baseline: probe.baseline,
          };
          probe.watching = false;
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const stamp = () => {
      const probe = window.__MEASURE__;
      if (probe.watching && probe.t0 === 0) {
        probe.t0 = performance.now();
        probe.frames = 0;
      }
    };
    window.addEventListener('keydown', stamp, true);
    window.addEventListener('pointerdown', stamp, true);
    window.addEventListener('touchstart', stamp, true);
    window.addEventListener(
      'pointermove',
      () => {
        const probe = window.__MEASURE__;
        if (probe.watching && probe.kind === 'steer') {
          probe.t0 = performance.now();
          probe.frames = 0;
        }
      },
      true,
    );
    window.__ARM__ = (kind) => {
      const probe = window.__MEASURE__;
      probe.kind = kind;
      probe.baseline = snap();
      probe.result = null;
      probe.frames = 0;
      probe.watching = true;
      probe.t0 = 0;
    };
  });
}

async function waitResult(page, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const result = await page.evaluate(() => window.__MEASURE__.result);
    if (result) return result;
    await page.waitForTimeout(16);
  }
  fail('timed out waiting for input-to-motion');
}

async function fpsSample(page) {
  return page.evaluate(async () => {
    const stamps = [];
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        stamps.push(now);
        if (now - start >= 1200) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const gaps = [];
    for (let i = 1; i < stamps.length; i += 1) gaps.push(stamps[i] - stamps[i - 1]);
    const avg = gaps.reduce((sum, gap) => sum + gap, 0) / Math.max(1, gaps.length);
    const ordered = gaps.slice().sort((a, b) => a - b);
    return {
      fps: Number((1000 / avg).toFixed(2)),
      medianMs: Number((ordered[Math.floor(ordered.length / 2)] ?? 0).toFixed(1)),
    };
  });
}

async function resetDrive(page) {
  await page.keyboard.up('ArrowLeft').catch(() => {});
  await page.keyboard.up('ArrowUp').catch(() => {});
  await page.keyboard.up('ArrowDown').catch(() => {});
  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.waitForTimeout(220);
  await installProbe(page);
}

function assertMotion(label, result, extra) {
  if (!result || result.frames > MAX_FRAMES) fail(`${label} took ${result?.frames ?? 'no'} frames`);
  if (extra) extra(result);
}

async function desktopMeasure(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await boot(page);
  await installProbe(page);
  const fps = await fpsSample(page);

  const idle = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return {
      lapTime: window.__KIT__.getKart().lapTime,
      text: document.querySelector('#lap-readout')?.textContent ?? '',
      speed: window.__KIT__.getPose().speed,
    };
  });
  if (idle.lapTime !== 0 || !/LAP 1 · 00:00\.0/.test(idle.text) || Math.abs(idle.speed) > 0.05) {
    fail(`lap timer ran while stopped: ${JSON.stringify(idle)}`);
  }

  await page.evaluate(() => window.__ARM__('steer'));
  await page.keyboard.down('ArrowLeft');
  const steer = await waitResult(page);
  assertMotion('desktop steer', steer, (result) => {
    if (Math.abs(result.sample.steer) < 29.5) fail(`desktop steer not full lock: ${result.sample.steer}`);
  });
  await resetDrive(page);

  await page.evaluate(() => window.__ARM__('gas'));
  await page.keyboard.down('ArrowUp');
  const gas = await waitResult(page);
  assertMotion('desktop gas', gas);
  await page.keyboard.up('ArrowUp');
  await resetDrive(page);

  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__ARM__('brake'));
  await page.keyboard.down('ArrowDown');
  const brake = await waitResult(page);
  assertMotion('desktop brake', brake);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.up('ArrowUp');

  await resetDrive(page);
  const top = await page.evaluate(async () => {
    const kit = window.__KIT__;
    kit.setDriveInput(1, 0);
    let peak = 0;
    const start = performance.now();
    while (performance.now() - start < 8000) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      peak = Math.max(peak, Math.abs(kit.getPose().speed));
      if (peak > 86 && Math.abs(kit.getPose().speed - peak) < 0.05 && performance.now() - start > 900) break;
    }
    kit.setDriveInput(0, 0);
    return peak;
  });
  if (!(top > OLD_TOP)) fail(`top speed ${top} is not above ${OLD_TOP}`);
  await page.close();
  return { fps, idle, steer, gas, brake, top };
}

async function mobileMeasure(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  await boot(page);
  await installProbe(page);
  const fps = await fpsSample(page);
  const boxes = await page.evaluate(() => {
    const box = (sel) => {
      const rect = document.querySelector(sel).getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    return { wheel: box('#steer-wheel'), gas: box('#drive-gas'), brake: box('#drive-brake') };
  });
  const client = await page.context().newCDPSession(page);

  await page.evaluate(() => window.__ARM__('steer'));
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: boxes.wheel.x, y: boxes.wheel.y, id: 1 }],
  });
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: boxes.wheel.x - 28, y: boxes.wheel.y, id: 1 }],
  });
  const steer = await waitResult(page);
  assertMotion('touch steer', steer);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.waitForTimeout(220);
  await installProbe(page);

  await page.evaluate(() => window.__ARM__('gas'));
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: boxes.gas.x, y: boxes.gas.y, id: 2 }],
  });
  const gas = await waitResult(page);
  assertMotion('touch gas', gas);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__ARM__('brake'));
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: boxes.gas.x, y: boxes.gas.y, id: 2 },
      { x: boxes.brake.x, y: boxes.brake.y, id: 3 },
    ],
  });
  const brake = await waitResult(page);
  assertMotion('touch brake', brake);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.close();
  return { fps, steer, gas, brake };
}

function row(name, result) {
  return `${name.padEnd(16)} ${String(result.frames).padStart(2)} fr  ${result.ms.toFixed(1).padStart(7)} ms`;
}

const preview = await ensurePreview();
const browser = await launch();
try {
  const desktop = await desktopMeasure(browser);
  const mobile = await mobileMeasure(browser);
  console.log('Drive measure');
  console.log(`desktop fps ${desktop.fps.fps}  median ${desktop.fps.medianMs} ms`);
  console.log(`mobile  fps ${mobile.fps.fps}  median ${mobile.fps.medianMs} ms`);
  console.log(row('desktop steer', desktop.steer));
  console.log(row('desktop gas', desktop.gas));
  console.log(row('desktop brake', desktop.brake));
  console.log(row('touch steer', mobile.steer));
  console.log(row('touch gas', mobile.gas));
  console.log(row('touch brake', mobile.brake));
  console.log(`top speed        ${desktop.top.toFixed(1)}  (${(desktop.top / 32).toFixed(1)} m/s)`);
  console.log(`lap idle         ${desktop.idle.text}`);
  console.log('measure:drive passed');
} finally {
  await browser.close();
  if (preview) preview.kill('SIGTERM');
}
