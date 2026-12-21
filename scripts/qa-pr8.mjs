#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4198;
const SHOT_DIR = '/opt/cursor/artifacts';
const CONE_A = { x: -220, z: 0 };
const CONE_B = { x: 220, z: 0 };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

function serve() {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  }).listen(PORT, '127.0.0.1');
}

function inBand(value, min, max) {
  return value >= min && value <= max;
}

function sameUp(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6;
}

async function assertClean(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${label}: horizontal overflow ${overflow}px`);
}

async function openApp(page) {
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('buildbench-car-01'));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__ && document.querySelector('#viewport canvas'));
}

async function enterDriveCourse(page) {
  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.click('#mode-drive');
  await page.waitForTimeout(400);
  await page.waitForFunction(() => window.__KIT__.courseVisible() && window.__KIT__.getMode() === 'drive');
}

async function assertCourseVisible(page, label, width) {
  const snap = await page.evaluate(() => ({
    layout: window.__KIT__.courseScreenLayout(),
    headerBottom: document.querySelector('.top-bar')?.getBoundingClientRect().bottom ?? 0,
    hudTop: document.querySelector('#drive-hud')?.getBoundingClientRect().top ?? window.innerHeight,
    pose: window.__KIT__.getPose(),
    visible: window.__KIT__.courseVisible(),
  }));
  if (!snap.visible) throw new Error(`${label} course hidden`);
  const top = snap.headerBottom + 4;
  const bottom = snap.hudTop - 4;
  if (snap.layout.cones.length < 2) throw new Error(`${label} missing cones`);
  for (const [i, cone] of snap.layout.cones.entries()) {
    if (!inBand(cone.x, 8, width - 8) || !inBand(cone.y, top, bottom)) {
      throw new Error(`${label} cone ${i} off-screen ${JSON.stringify({ cone, top, bottom, layout: snap.layout })}`);
    }
  }
  const chalk = snap.layout.chalk;
  if (
    !inBand(chalk.left, 4, width - 4) ||
    !inBand(chalk.right, 4, width - 4) ||
    !inBand(chalk.top, top, bottom) ||
    !inBand(chalk.bottom, top, bottom)
  ) {
    throw new Error(`${label} figure-8 off-screen ${JSON.stringify({ chalk, top, bottom })}`);
  }
  return snap;
}

async function assertCarTracked(page, label, width) {
  const snap = await page.evaluate(() => ({
    car: window.__KIT__.carScreenPoint(),
    pose: window.__KIT__.getPose(),
    cam: window.__KIT__.getCameraPosition(),
    look: window.__KIT__.getLookTarget(),
    up: window.__KIT__.getCameraUp(),
    headerBottom: document.querySelector('.top-bar')?.getBoundingClientRect().bottom ?? 0,
    consoleTop: document.querySelector('#drive-console')?.hidden
      ? window.innerHeight
      : (document.querySelector('#drive-console')?.getBoundingClientRect().top ?? window.innerHeight),
  }));
  const safeTop = snap.headerBottom + 16;
  const safeBottom = snap.consoleTop - 16;
  if (!inBand(snap.car.x, 28, width - 28) || !inBand(snap.car.y, safeTop, safeBottom)) {
    throw new Error(`${label} car left safe band ${JSON.stringify({ ...snap, safeTop, safeBottom })}`);
  }
  if (Math.abs(snap.look.x - snap.pose.x) > 1.5 || Math.abs(snap.look.z - snap.pose.z) > 1.5) {
    throw new Error(`${label} camera not tracking car 1:1 ${JSON.stringify(snap)}`);
  }
  if (Math.abs(snap.cam.x - snap.pose.x) > 1.5 || Math.abs(snap.cam.z - snap.pose.z) > 1.5) {
    throw new Error(`${label} camera not centered above car ${JSON.stringify(snap)}`);
  }
  if (!sameUp(snap.up, { x: -1, y: 0, z: 0 })) {
    throw new Error(`${label} camera.up ${JSON.stringify(snap.up)}`);
  }
  return snap;
}

async function driveAroundCone(page, label) {
  const start = await page.evaluate(() => window.__KIT__.getPose());
  let minCone = Number.POSITIVE_INFINITY;
  let maxAbsYaw = 0;
  const started = Date.now();
  while (Date.now() - started < 9000) {
    const sample = await page.evaluate(() => {
      const pose = window.__KIT__.getPose();
      const cones = [
        { x: -220, z: 0 },
        { x: 220, z: 0 },
      ];
      const distA = Math.hypot(pose.x - cones[0].x, pose.z - cones[0].z);
      const distB = Math.hypot(pose.x - cones[1].x, pose.z - cones[1].z);
      return { pose, distA, distB, up: window.__KIT__.getCameraUp(), look: window.__KIT__.getLookTarget() };
    });
    minCone = Math.min(minCone, sample.distA, sample.distB);
    maxAbsYaw = Math.max(maxAbsYaw, Math.abs(sample.pose.yaw - start.yaw));
    if (Math.abs(sample.look.x - sample.pose.x) > 1.5 || Math.abs(sample.look.z - sample.pose.z) > 1.5) {
      throw new Error(`${label} camera lost 1:1 tracking ${JSON.stringify(sample)}`);
    }
    if (!sameUp(sample.up, { x: -1, y: 0, z: 0 })) {
      throw new Error(`${label} camera.up rotated ${JSON.stringify(sample.up)}`);
    }
    if (minCone < 52) {
      throw new Error(`${label} clipped a cone at ${minCone.toFixed(1)} mm ${JSON.stringify(sample.pose)}`);
    }

    const targetCone = sample.distB <= sample.distA ? CONE_B : CONE_A;
    const dx = sample.pose.x - targetCone.x;
    const dz = sample.pose.z - targetCone.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nearestOnLoop = {
      x: targetCone.x + (dx / dist) * 185,
      z: targetCone.z + (dz / dist) * 185,
    };
    const look = dist > 230 ? nearestOnLoop : {
      x: targetCone.x + Math.cos(Math.atan2(dz, dx) - 0.55) * 185,
      z: targetCone.z + Math.sin(Math.atan2(dz, dx) - 0.55) * 185,
    };
    const desired = Math.atan2(look.z - sample.pose.z, look.x - sample.pose.x);
    let err = desired - sample.pose.yaw;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, err / (30 * Math.PI / 180)));
    await page.evaluate((axis) => window.__KIT__.setDriveInput(1, axis), steer);
    await page.waitForTimeout(50);
  }
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  if (minCone > 210) {
    throw new Error(`${label} never approached a cone loop (min ${minCone.toFixed(1)} mm)`);
  }
  if (maxAbsYaw < 0.7) {
    throw new Error(`${label} did not arc around a cone (yaw delta ${maxAbsYaw.toFixed(2)})`);
  }
  return { minCone, maxAbsYaw };
}

const server = serve();
const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  headless: true,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const errors = [];
const results = [];

try {
  mkdirSync(SHOT_DIR, { recursive: true });

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  desktop.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`desktop: ${msg.text()}`);
  });
  desktop.on('pageerror', (err) => errors.push(`desktop: ${String(err)}`));
  await openApp(desktop);
  await enterDriveCourse(desktop);
  await assertCourseVisible(desktop, 'desktop spawn', 1440);
  await assertCarTracked(desktop, 'desktop spawn', 1440);
  await desktop.screenshot({ path: join(SHOT_DIR, 'qa-pr8-course-desktop.png'), type: 'png' });
  results.push('desktop spawn shows both cones and the physics-scaled figure-8');

  await desktop.keyboard.down('w');
  await desktop.keyboard.down('d');
  await desktop.waitForTimeout(1600);
  await assertCarTracked(desktop, 'desktop mid-turn', 1440);
  await desktop.keyboard.up('d');
  await desktop.keyboard.up('w');
  results.push('desktop world-fixed 1:1 camera stays intact while driving and turning');

  await desktop.evaluate(() => {
    window.__KIT__.enterBench();
    window.__KIT__.enterDrive();
  });
  await desktop.waitForTimeout(300);
  const desktopArc = await driveAroundCone(desktop, 'desktop loop');
  await assertCarTracked(desktop, 'desktop after loop', 1440);
  results.push(`desktop full-lock arc around a cone stayed clear (${desktopArc.minCone.toFixed(1)} mm)`);
  await assertClean(desktop, 'desktop');

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mobile: ${msg.text()}`);
  });
  mobile.on('pageerror', (err) => errors.push(`mobile: ${String(err)}`));
  await openApp(mobile);
  await enterDriveCourse(mobile);
  await assertCourseVisible(mobile, 'mobile spawn', 390);
  await assertCarTracked(mobile, 'mobile spawn', 390);
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-pr8-course-mobile.png'), type: 'png' });
  results.push('mobile spawn shows both cones and the physics-scaled figure-8');

  await mobile.keyboard.down('w');
  await mobile.keyboard.down('a');
  await mobile.waitForTimeout(1600);
  await assertCarTracked(mobile, 'mobile mid-turn', 390);
  await mobile.keyboard.up('a');
  await mobile.keyboard.up('w');
  results.push('mobile world-fixed 1:1 camera stays intact while driving and turning');

  await mobile.evaluate(() => {
    window.__KIT__.enterBench();
    window.__KIT__.enterDrive();
  });
  await mobile.waitForTimeout(300);
  const mobileArc = await driveAroundCone(mobile, 'mobile loop');
  await assertCarTracked(mobile, 'mobile after loop', 390);
  results.push(`mobile full-lock arc around a cone stayed clear (${mobileArc.minCone.toFixed(1)} mm)`);
  await assertClean(mobile, 'mobile');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} finally {
  await browser.close();
  server.close();
}
