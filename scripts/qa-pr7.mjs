#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4197;
const SHOT_DIR = '/opt/cursor/artifacts';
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

async function waitReport(page) {
  await page.waitForFunction(() => window.__KIT__.crashReport() && !document.querySelector('#crash-report')?.hidden, null, {
    timeout: 8000,
  });
}

async function waitImpact(page) {
  await page.waitForFunction(
    () => window.__KIT__.crashActive() && !window.__KIT__.crashReport() && window.__KIT__.getPose().x > 140,
    null,
    { timeout: 8000 },
  );
}

function sameUp(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6;
}

async function assertCourseVisible(page, label, width) {
  const snap = await page.evaluate(() => ({
    layout: window.__KIT__.courseScreenLayout(),
    headerBottom: document.querySelector('.top-bar')?.getBoundingClientRect().bottom ?? 0,
    hudTop: document.querySelector('#drive-hud')?.getBoundingClientRect().top ?? window.innerHeight,
    pose: window.__KIT__.getPose(),
  }));
  const top = snap.headerBottom + 4;
  const bottom = snap.hudTop - 4;
  if (snap.layout.cones.length < 2) throw new Error(`${label} missing cones`);
  for (const [i, cone] of snap.layout.cones.entries()) {
    if (!inBand(cone.x, 8, width - 8) || !inBand(cone.y, top, bottom)) {
      throw new Error(`${label} cone ${i} off-screen ${JSON.stringify({ cone, top, bottom })}`);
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
}

async function assertCarSafe(page, label, width) {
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
  return snap;
}

async function assertWheelSynced(page, label) {
  const snap = await page.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
    wheel: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '999'),
  }));
  if (Math.abs(snap.wheel - snap.steer * 4) > 1.2) {
    throw new Error(`${label} SVG wheel desync ${JSON.stringify(snap)}`);
  }
  return snap;
}

async function dragWheel(page, start, dx) {
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y, { steps: 12 });
  await page.waitForTimeout(50);
  const held = await assertWheelSynced(page, `drag ${dx}`);
  await page.mouse.up();
  await page.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 2500 });
  return held;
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
  await desktop.evaluate(() => window.__KIT__.autoAssemble());
  await desktop.click('#mode-drive');
  await desktop.waitForTimeout(350);
  await assertCourseVisible(desktop, 'desktop spawn', 1440);
  const desktopSpawn = await desktop.evaluate(() => ({
    up: window.__KIT__.getCameraUp(),
    pose: window.__KIT__.getPose(),
  }));
  if (!sameUp(desktopSpawn.up, { x: -1, y: 0, z: 0 })) {
    throw new Error(`desktop drive camera.up ${JSON.stringify(desktopSpawn.up)}`);
  }
  await assertCarSafe(desktop, 'desktop spawn', 1440);
  results.push('desktop spawn keeps world-fixed camera, cones, and figure-8');

  await desktop.keyboard.down('w');
  await desktop.keyboard.down('a');
  await desktop.waitForTimeout(1800);
  const desktopTurn = await assertCarSafe(desktop, 'desktop mid-turn', 1440);
  if (!sameUp(desktopTurn.up, desktopSpawn.up)) {
    throw new Error(`desktop camera.up rotated ${JSON.stringify(desktopTurn.up)}`);
  }
  if (Math.abs(desktopTurn.pose.yaw - Math.PI) < 0.08) {
    throw new Error(`desktop car did not turn ${JSON.stringify(desktopTurn.pose)}`);
  }
  await desktop.keyboard.up('a');
  await desktop.keyboard.up('w');
  results.push('desktop Drive camera.up stays constant while the car turns');

  const svg = await desktop.locator('.steer-wheel-svg').boundingBox();
  if (!svg) throw new Error('desktop steering wheel missing');
  const cx = svg.x + svg.width / 2;
  const cy = svg.y + svg.height / 2;
  const rim = { x: cx + svg.width / 2 - 3, y: cy };
  const centerLeft = await dragWheel(desktop, { x: cx, y: cy }, -55);
  const centerRight = await dragWheel(desktop, { x: cx, y: cy }, 55);
  const rimLeft = await dragWheel(desktop, rim, -55);
  const rimRight = await dragWheel(desktop, rim, 55);
  for (const [label, held, sign] of [
    ['center left', centerLeft, -1],
    ['center right', centerRight, 1],
    ['rim left', rimLeft, -1],
    ['rim right', rimRight, 1],
  ]) {
    if (sign < 0 && (!(held.steer <= -29) || !(held.wheel <= -110))) {
      throw new Error(`${label} missed lock ${JSON.stringify(held)}`);
    }
    if (sign > 0 && (!(held.steer >= 29) || !(held.wheel >= 110))) {
      throw new Error(`${label} missed lock ${JSON.stringify(held)}`);
    }
  }
  const overLeft = await dragWheel(desktop, rim, -300);
  const overRight = await dragWheel(desktop, { x: cx, y: cy }, 300);
  if (!(overLeft.steer <= -29) || overLeft.steer > 0 || overLeft.wheel > 0) {
    throw new Error(`-300px flipped ${JSON.stringify(overLeft)}`);
  }
  if (!(overRight.steer >= 29) || overRight.steer < 0 || overRight.wheel < 0) {
    throw new Error(`+300px flipped ${JSON.stringify(overRight)}`);
  }
  results.push('desktop whole-wheel 55px lock, ±300px clamp, and SVG sync');

  await desktop.evaluate(() => {
    const wheel = document.querySelector('#steer-wheel');
    const box = wheel.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const fire = (type, id, px, py) =>
      wheel.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: px, clientY: py, bubbles: true, pointerType: 'touch' }));
    fire('pointerdown', 11, x, y);
    fire('pointerdown', 12, x, y);
  });
  await desktop.mouse.move(cx, cy);
  await desktop.mouse.down();
  await desktop.mouse.move(cx - 55, cy, { steps: 10 });
  await desktop.waitForTimeout(50);
  const takeover = await desktop.evaluate(() => window.__KIT__.getSteerAngle());
  await desktop.mouse.up();
  if (!(takeover <= -25)) throw new Error(`dropped pointer takeover failed ${takeover}`);
  await desktop.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 2500 });
  results.push('dropped pointerup never deadlocks steering');

  await desktop.click('#safety-test');
  await desktop.waitForTimeout(180);
  const desktopCrashChrome = await desktop.evaluate(() => ({
    consoleHidden: document.querySelector('#drive-console')?.hidden ?? false,
    crash: window.__KIT__.crashActive(),
  }));
  if (!desktopCrashChrome.crash || !desktopCrashChrome.consoleHidden) {
    throw new Error(`desktop Safety Test console ${JSON.stringify(desktopCrashChrome)}`);
  }
  await waitImpact(desktop);
  const desktopImpact = await desktop.evaluate(() => {
    const pose = window.__KIT__.getPose();
    const params = window.__KIT__.getState().p;
    const face = 220 - 18 / 2;
    const tireLead = pose.x + params.wheelbase / 2 + params.wheelRadius;
    const nose = pose.x + (params.wheelbase + 24) / 2;
    return { pose, face, tireLead, nose, gap: face - Math.max(tireLead, nose) };
  });
  if (desktopImpact.tireLead > desktopImpact.face + 0.4 || desktopImpact.nose > desktopImpact.face + 0.4) {
    throw new Error(`desktop front clipped into barrier ${JSON.stringify(desktopImpact)}`);
  }
  if (desktopImpact.gap > 1.2) throw new Error(`desktop impact not flush ${JSON.stringify(desktopImpact)}`);
  await desktop.screenshot({ path: join(SHOT_DIR, 'qa-pr7-crash-desktop.png'), type: 'png' });
  await waitReport(desktop);
  const desktopReportConsole = await desktop.evaluate(() => document.querySelector('#drive-console')?.hidden ?? false);
  if (!desktopReportConsole) throw new Error('desktop report left Drive console visible');
  await desktop.click('#crash-back');
  await desktop.waitForTimeout(250);
  const desktopBack = await desktop.evaluate(() => ({
    crash: window.__KIT__.crashActive(),
    consoleHidden: document.querySelector('#drive-console')?.hidden ?? true,
    mode: window.__KIT__.getMode(),
  }));
  if (desktopBack.crash || desktopBack.consoleHidden || desktopBack.mode !== 'drive') {
    throw new Error(`desktop Back to Drive ${JSON.stringify(desktopBack)}`);
  }
  await assertCarSafe(desktop, 'desktop Back to Drive', 1440);
  await assertClean(desktop, 'desktop');
  results.push('desktop Safety Test flush tires, hidden console, and Back to Drive');

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mobile: ${msg.text()}`);
  });
  mobile.on('pageerror', (err) => errors.push(`mobile: ${String(err)}`));
  await openApp(mobile);
  await mobile.evaluate(() => window.__KIT__.autoAssemble());
  await mobile.click('#mode-drive');
  await mobile.waitForTimeout(400);
  await assertCourseVisible(mobile, 'mobile spawn', 390);
  const mobileSpawn = await mobile.evaluate(() => window.__KIT__.getCameraUp());
  if (!sameUp(mobileSpawn, { x: -1, y: 0, z: 0 })) {
    throw new Error(`mobile drive camera.up ${JSON.stringify(mobileSpawn)}`);
  }
  await assertCarSafe(mobile, 'mobile spawn', 390);

  await mobile.keyboard.down('w');
  await mobile.keyboard.down('a');
  await mobile.waitForTimeout(1600);
  const mobileTurn = await assertCarSafe(mobile, 'mobile mid-turn', 390);
  if (!sameUp(mobileTurn.up, mobileSpawn)) {
    throw new Error(`mobile camera.up rotated ${JSON.stringify(mobileTurn.up)}`);
  }
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-pr7-drive-turn-mobile.png'), type: 'png' });
  await mobile.keyboard.up('a');
  await mobile.keyboard.up('w');
  results.push('mobile world-fixed Drive camera, spawn course, and mid-turn safe band');

  const mobileSvg = await mobile.locator('.steer-wheel-svg').boundingBox();
  if (!mobileSvg) throw new Error('mobile steering wheel missing');
  const mcx = mobileSvg.x + mobileSvg.width / 2;
  const mcy = mobileSvg.y + mobileSvg.height / 2;
  const mobileRim = { x: mcx, y: mcy + mobileSvg.height / 2 - 3 };
  const mobileCenter = await dragWheel(mobile, { x: mcx, y: mcy }, -55);
  const mobileOuter = await dragWheel(mobile, mobileRim, 55);
  if (!(mobileCenter.steer <= -29) || !(mobileOuter.steer >= 29)) {
    throw new Error(`mobile whole-wheel lock ${JSON.stringify({ mobileCenter, mobileOuter })}`);
  }
  results.push('mobile whole-wheel horizontal steering');

  await mobile.click('#safety-test');
  await mobile.waitForTimeout(180);
  const mobileCrashChrome = await mobile.evaluate(() => document.querySelector('#drive-console')?.hidden ?? false);
  if (!mobileCrashChrome) throw new Error('mobile Safety Test did not hide Drive console');
  await waitImpact(mobile);
  const mobileImpact = await mobile.evaluate(() => {
    const pose = window.__KIT__.getPose();
    const params = window.__KIT__.getState().p;
    const face = 220 - 18 / 2;
    const tireLead = pose.x + params.wheelbase / 2 + params.wheelRadius;
    const cam = window.__KIT__.getCameraPosition();
    return { pose, face, tireLead, cam, dist: Math.hypot(cam.x - pose.x, cam.y, cam.z - pose.z) };
  });
  if (mobileImpact.tireLead > mobileImpact.face + 0.4) {
    throw new Error(`mobile front clipped into barrier ${JSON.stringify(mobileImpact)}`);
  }
  if (mobileImpact.dist < 420) {
    throw new Error(`mobile crash camera still tight ${JSON.stringify(mobileImpact)}`);
  }
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-pr7-crash-mobile.png'), type: 'png' });
  await waitReport(mobile);
  await mobile.click('#crash-back');
  await mobile.waitForTimeout(250);
  await assertCarSafe(mobile, 'mobile Back to Drive', 390);
  const mobileBack = await mobile.evaluate(() => ({
    crash: window.__KIT__.crashActive(),
    consoleHidden: document.querySelector('#drive-console')?.hidden ?? true,
  }));
  if (mobileBack.crash || mobileBack.consoleHidden) {
    throw new Error(`mobile Back to Drive ${JSON.stringify(mobileBack)}`);
  }
  await assertClean(mobile, 'mobile');
  results.push('mobile Safety Test framing, flush tires, and Back to Drive');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} finally {
  await browser.close();
  server.close();
}
