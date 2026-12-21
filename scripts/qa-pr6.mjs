#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4196;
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

async function dockDragAssemble(page) {
  await page.evaluate(() => {
    localStorage.removeItem('buildbench-car-01');
    window.__KIT__.resetBench();
  });
  await page.waitForTimeout(250);
  const placeOrder = [
    ['chassis', 'chassis', 'workbench'],
    ['rear-axle', 'axle', 'chassis.rear-bearing-l'],
    ['wheel-rl', 'wheels', 'rear-axle.seat-l'],
    ['wheel-rr', 'wheels', 'rear-axle.seat-r'],
    ['clip-1', 'caps', 'wheel-rl.hub'],
    ['clip-2', 'caps', 'wheel-rr.hub'],
    ['kingpin-l', 'kingpins', 'chassis.kingpin-l'],
    ['kingpin-r', 'kingpins', 'chassis.kingpin-r'],
    ['knuckle-l', 'knuckles', 'kingpin-l.pin'],
    ['knuckle-r', 'knuckles', 'kingpin-r.pin'],
    ['wheel-fl', 'wheels', 'knuckle-l.stub'],
    ['wheel-fr', 'wheels', 'knuckle-r.stub'],
    ['clip-3', 'caps', 'wheel-fl.hub'],
    ['clip-4', 'caps', 'wheel-fr.hub'],
    ['clip-5', 'caps', 'kingpin-l.pin'],
    ['clip-6', 'caps', 'kingpin-r.pin'],
    ['rack', 'rack', 'chassis.rack-guide'],
    ['link-l', 'links', 'rack.end-l'],
    ['link-r', 'links', 'rack.end-r'],
    ['steer-pinion', 'steer', 'chassis.steer-mount'],
  ];
  let seated = 0;
  for (const [partId, groupId, seatId] of placeOrder) {
    await page.locator(`[data-group="${groupId}"]`).scrollIntoViewIfNeeded();
    const liveSlot = await page.locator(`[data-group="${groupId}"]`).boundingBox();
    if (!liveSlot) throw new Error(`missing live tray slot ${groupId}`);
    await page.mouse.move(liveSlot.x + liveSlot.width / 2, liveSlot.y + liveSlot.height / 2);
    await page.mouse.down();
    await page.mouse.move(liveSlot.x + liveSlot.width / 2 + 12, liveSlot.y + liveSlot.height / 2 - 18, { steps: 3 });
    await page.waitForTimeout(60);
    const seat = await page.evaluate((id) => window.__KIT__.portScreenPoint(id), seatId);
    if (!seat) throw new Error(`missing seat ${seatId} for ${partId}`);
    await page.mouse.move(seat.x, seat.y, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    const on = await page.evaluate((id) => window.__KIT__.getState().a.includes(id), partId);
    if (!on) throw new Error(`dock-drag did not seat ${partId} on ${seatId}`);
    seated += 1;
  }
  if (seated !== 20) throw new Error(`desktop dock-drag seated ${seated}/20`);
  return seated;
}

async function sampleDaylight(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('#viewport canvas');
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return null;
    const pts = [
      [Math.floor(canvas.width * 0.5), Math.floor(canvas.height * 0.18)],
      [16, 16],
      [canvas.width - 16, 16],
    ];
    return pts.map(([x, y]) => {
      const d = new Uint8Array(4);
      gl.readPixels(x, canvas.height - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
      return { r: d[0], g: d[1], b: d[2] };
    });
  });
}

function isDaylight(sample) {
  if (!sample) return false;
  return sample.every(
    (px) => px.r >= 235 && px.g >= 235 && px.b >= 235 && Math.abs(px.r - px.b) < 12 && Math.abs(px.r - px.g) < 12,
  );
}

function inBand(value, min, max) {
  return value >= min && value <= max;
}

async function waitReport(page) {
  await page.waitForFunction(() => window.__KIT__.crashReport() && !document.querySelector('#crash-report')?.hidden, null, {
    timeout: 8000,
  });
}

async function assertReport(page, label) {
  const text = await page.locator('#crash-report').innerText();
  for (const needle of [
    'EURO NCAP · MULTI POTATO SAFETY PROTOCOL',
    'Tuber Survival Report',
    '100% (birch intact)',
    'Add butter and salt',
    '★★★★★ Chassis · ★☆☆☆☆ Potato',
    'Run again',
    'Back to Drive',
  ]) {
    if (!text.includes(needle)) throw new Error(`${label} report missing ${needle}: ${text}`);
  }
  if (!/\d+% \(mashed\)/.test(text)) throw new Error(`${label} passenger integrity missing`);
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

  const og = await fetch(`http://127.0.0.1:${PORT}/og-buildbench-car.png`);
  if (og.status !== 200) throw new Error(`og image status ${og.status}`);
  results.push('og-buildbench-car.png HTTP 200');

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  desktop.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`desktop: ${msg.text()}`);
  });
  desktop.on('pageerror', (err) => errors.push(`desktop: ${String(err)}`));
  await openApp(desktop);

  const meta = await desktop.evaluate(() => ({
    description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
    ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content'),
    twitter: document.querySelector('meta[name="twitter:card"]')?.getAttribute('content'),
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  if (meta.description !== 'Put together a wooden push-car with working rack-and-pinion steering and drive it in your browser.') {
    throw new Error(`meta description ${meta.description}`);
  }
  if (meta.ogTitle !== 'How to Build a Car — Multi Potato Studio' || meta.twitter !== 'summary_large_image') {
    throw new Error(`og/twitter meta ${JSON.stringify(meta)}`);
  }
  results.push('OG and Twitter meta tags present');

  await desktop.waitForTimeout(400);
  const daylight = await sampleDaylight(desktop);
  if (!isDaylight(daylight)) throw new Error(`desktop background not daylight ${JSON.stringify(daylight)}`);
  results.push('desktop Pure Daylight White background');

  const hiddenOnBench = await desktop.evaluate(() => ({
    course: document.querySelector('#course-toggle')?.hidden ?? true,
    safety: document.querySelector('#safety-test')?.hidden ?? true,
  }));
  if (!hiddenOnBench.course || !hiddenOnBench.safety) throw new Error('Course/Safety Test visible on Bench');

  await desktop.click('#mode-tune');
  await desktop.waitForTimeout(150);
  const hiddenOnTune = await desktop.evaluate(() => ({
    course: document.querySelector('#course-toggle')?.hidden ?? true,
    safety: document.querySelector('#safety-test')?.hidden ?? true,
  }));
  if (!hiddenOnTune.course || !hiddenOnTune.safety) throw new Error('Course/Safety Test visible on Tune');
  await desktop.click('#mode-bench');

  await desktop.evaluate(() => window.__KIT__.enterDrive());
  await desktop.waitForTimeout(150);
  const unbuiltDrive = await desktop.evaluate(() => ({
    course: document.querySelector('#course-toggle')?.hidden ?? true,
    safety: document.querySelector('#safety-test')?.hidden ?? true,
    visible: window.__KIT__.courseVisible(),
  }));
  if (!unbuiltDrive.course || !unbuiltDrive.safety || unbuiltDrive.visible) {
    throw new Error(`unbuilt Drive showed course ${JSON.stringify(unbuiltDrive)}`);
  }
  await desktop.evaluate(() => window.__KIT__.enterBench());
  results.push('Course and Safety Test hidden in Bench, Tune, and unbuilt Drive');

  await desktop.click('#manual-toggle');
  for (let i = 0; i < 5; i += 1) await desktop.click('#manual-next');
  const manual = await desktop.evaluate(() => {
    const bridge = document.querySelector('#studio-bridge');
    const link = bridge?.querySelector('a');
    return {
      hidden: bridge?.hidden ?? true,
      text: bridge?.textContent ?? '',
      href: link?.getAttribute('href') ?? '',
      step: document.querySelector('#manual-step-num')?.textContent ?? '',
    };
  });
  if (manual.hidden || manual.step !== 'Step 6 of 6' || !manual.text.includes('See the studio →') || manual.href !== 'https://nightlab.dev') {
    throw new Error(`manual step 6 bridge ${JSON.stringify(manual)}`);
  }
  if (!manual.text.includes('No. 1 from Multi Potato Studio — built by one human and six AI bots.')) {
    throw new Error(`manual studio copy ${manual.text}`);
  }
  await desktop.click('#manual-toggle');
  results.push('Manual Step 6/6 contains See the studio →');

  const seated = await dockDragAssemble(desktop);
  results.push(`desktop dock-drag seated ${seated}/20`);
  await desktop.waitForTimeout(450);
  const reframed = await desktop.evaluate(() => {
    const cam = window.__KIT__.getCameraPosition();
    return { cam, moved: Math.hypot(cam.x - 168, cam.y - 92, cam.z - 188) };
  });
  if (reframed.moved > 28) throw new Error(`20/20 auto-reframe missed overview ${JSON.stringify(reframed)}`);
  results.push('20/20 auto-reframe returned to 3/4 overview');

  await desktop.click('#mode-drive');
  await desktop.waitForTimeout(300);
  const driveUi = await desktop.evaluate(() => ({
    courseHidden: document.querySelector('#course-toggle')?.hidden ?? true,
    safetyHidden: document.querySelector('#safety-test')?.hidden ?? true,
    coursePressed: document.querySelector('#course-toggle')?.getAttribute('aria-pressed'),
    visible: window.__KIT__.courseVisible(),
    wheel: Boolean(document.querySelector('#steer-wheel')),
    gas: Boolean(document.querySelector('#drive-gas')),
    brake: Boolean(document.querySelector('#drive-brake')),
    pose: window.__KIT__.getPose(),
  }));
  if (driveUi.courseHidden || driveUi.safetyHidden || driveUi.coursePressed !== 'true' || !driveUi.visible) {
    throw new Error(`drive course chrome ${JSON.stringify(driveUi)}`);
  }
  if (!driveUi.wheel || !driveUi.gas || !driveUi.brake) throw new Error('Option A wheel/pedals missing');
  if (Math.abs(driveUi.pose.z - 110) > 1 || Math.abs(driveUi.pose.yaw - Math.PI) > 0.05) {
    throw new Error(`course spawn ${JSON.stringify(driveUi.pose)}`);
  }

  const svg = await desktop.locator('.steer-wheel-svg').boundingBox();
  if (!svg) throw new Error('steering wheel SVG missing');
  const cx = svg.x + svg.width / 2;
  const cy = svg.y + svg.height / 2;
  await desktop.mouse.move(cx, cy);
  await desktop.mouse.down();
  await desktop.mouse.move(cx - 72, cy, { steps: 12 });
  await desktop.waitForTimeout(60);
  const left = await desktop.evaluate(() => window.__KIT__.getSteerAngle());
  await desktop.mouse.up();
  await desktop.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 2000 });
  await desktop.mouse.move(cx, cy);
  await desktop.mouse.down();
  await desktop.mouse.move(cx + 72, cy, { steps: 12 });
  await desktop.waitForTimeout(60);
  const right = await desktop.evaluate(() => window.__KIT__.getSteerAngle());
  await desktop.mouse.up();
  if (!(left <= -25) || !(right >= 25)) throw new Error(`Option A hub slides ${left} / ${right}`);
  await desktop.locator('#drive-gas').dispatchEvent('pointerdown');
  const gasPressed = await desktop.evaluate(() => document.querySelector('#drive-gas')?.getAttribute('data-pressed') === 'true');
  await desktop.locator('#drive-gas').dispatchEvent('pointerup');
  if (!gasPressed) throw new Error('Gas pedal did not depress');
  results.push('Option A wheel and pedals still pass');

  await desktop.click('#course-toggle');
  await desktop.waitForTimeout(80);
  const courseOff = await desktop.evaluate(() => ({
    visible: window.__KIT__.courseVisible(),
    pressed: document.querySelector('#course-toggle')?.getAttribute('aria-pressed'),
  }));
  if (courseOff.visible || courseOff.pressed !== 'false') throw new Error(`course toggle off ${JSON.stringify(courseOff)}`);
  await desktop.click('#course-toggle');
  await desktop.waitForTimeout(80);
  const courseOn = await desktop.evaluate(() => window.__KIT__.courseVisible());
  if (!courseOn) throw new Error('course toggle on failed');
  await desktop.screenshot({ path: join(SHOT_DIR, 'qa-buildbench-pr6-drive-course.png'), type: 'png' });
  results.push('Course toggle hides and shows cones');
  await assertClean(desktop, 'desktop drive');

  await desktop.click('#safety-test');
  await desktop.waitForTimeout(200);
  const desktopCrashChrome = await desktop.evaluate(() => ({
    consoleHidden: document.querySelector('#drive-console')?.hidden ?? false,
    statusHidden: document.querySelector('#drive-status')?.hidden ?? false,
    crash: window.__KIT__.crashActive(),
  }));
  if (!desktopCrashChrome.crash || !desktopCrashChrome.consoleHidden || !desktopCrashChrome.statusHidden) {
    throw new Error(`desktop Safety Test did not hide Drive console ${JSON.stringify(desktopCrashChrome)}`);
  }
  await waitReport(desktop);
  const desktopReportChrome = await desktop.evaluate(() => document.querySelector('#drive-console')?.hidden ?? false);
  if (!desktopReportChrome) throw new Error('desktop Tuber Survival Report left Drive console visible');
  await assertReport(desktop, 'desktop');
  await desktop.screenshot({ path: join(SHOT_DIR, 'qa-buildbench-pr6-crash-desktop.png'), type: 'png' });
  await desktop.click('#crash-again');
  await waitReport(desktop);
  await desktop.keyboard.press('Escape');
  await desktop.waitForTimeout(200);
  const restored = await desktop.evaluate(() => ({
    crash: window.__KIT__.crashActive(),
    leftovers: window.__KIT__.crashLeftovers(),
    visible: window.__KIT__.courseVisible(),
    reportHidden: document.querySelector('#crash-report')?.hidden ?? false,
    mode: window.__KIT__.getMode(),
  }));
  const restoredConsole = await desktop.evaluate(() => document.querySelector('#drive-console')?.hidden ?? true);
  if (restored.crash || restored.leftovers || !restored.visible || !restored.reportHidden || restored.mode !== 'drive' || restoredConsole) {
    throw new Error(`desktop crash reset ${JSON.stringify({ ...restored, restoredConsole })}`);
  }
  results.push('desktop Safety Test report and clean reset');
  results.push('Drive console hides during Safety Test and returns after Esc');

  await desktop.evaluate(() => {
    window.__KIT__.enterDrive();
    window.__KIT__.setDriveInput(0, 0);
  });
  await desktop.waitForTimeout(200);
  const wheelBox = await desktop.locator('.steer-wheel-svg').boundingBox();
  if (!wheelBox) throw new Error('wheel missing for P0 tests');
  const wcx = wheelBox.x + wheelBox.width / 2;
  const wcy = wheelBox.y + wheelBox.height / 2;
  const wr = wheelBox.width / 2 - 2;

  async function assertWheelSynced(label) {
    const snap = await desktop.evaluate(() => ({
      steer: window.__KIT__.getSteerAngle(),
      wheel: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '999'),
      status: document.querySelector('#drive-status')?.textContent ?? '',
    }));
    const expected = snap.steer * 4;
    if (Math.abs(snap.wheel - expected) > 1.2) {
      throw new Error(`${label} SVG wheel desync ${JSON.stringify({ ...snap, expected })}`);
    }
    const shown = Number((snap.status.match(/Steering (-?\d+)/) ?? [])[1] ?? '999');
    if (Math.abs(shown - Math.round(snap.steer)) > 1) {
      throw new Error(`${label} readout desync ${JSON.stringify(snap)}`);
    }
  }

  await desktop.keyboard.down('a');
  await desktop.waitForFunction(() => window.__KIT__.getSteerAngle() <= -18, null, { timeout: 3000 });
  await assertWheelSynced('keyboard left hold');
  await desktop.keyboard.up('a');
  await desktop.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 3000 });
  await assertWheelSynced('keyboard spring-back');
  results.push('SVG wheel stays synced with Steering readout');

  await desktop.evaluate(() => {
    const wheel = document.querySelector('#steer-wheel');
    const gas = document.querySelector('#drive-gas');
    const brake = document.querySelector('#drive-brake');
    const box = wheel.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const fire = (el, type, id, x, y) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
    fire(wheel, 'pointerdown', 11, cx, cy);
    fire(wheel, 'pointerdown', 12, cx, cy);
    fire(gas, 'pointerdown', 21, 0, 0);
    fire(gas, 'pointerdown', 22, 0, 0);
    fire(brake, 'pointerdown', 31, 0, 0);
    fire(brake, 'pointerdown', 32, 0, 0);
  });
  await desktop.mouse.move(wcx, wcy);
  await desktop.mouse.down();
  await desktop.mouse.move(wcx - 72, wcy, { steps: 10 });
  await desktop.waitForTimeout(50);
  const takeover = await desktop.evaluate(() => window.__KIT__.getSteerAngle());
  await desktop.mouse.up();
  if (!(takeover <= -25)) throw new Error(`dropped pointer takeover failed ${takeover}`);
  await desktop.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 3000 });
  await assertWheelSynced('after dropped touches');
  const gasAlive = await desktop.evaluate(() => {
    const gas = document.querySelector('#drive-gas');
    gas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 41, bubbles: true, pointerType: 'touch' }));
    const pressed = gas.getAttribute('data-pressed') === 'true';
    gas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 41, bubbles: true, pointerType: 'touch' }));
    return pressed;
  });
  if (!gasAlive) throw new Error('gas stayed blocked after dropped pointer');
  results.push('dropped pointerup/pointercancel never blocks Wheel, Gas, or Brake');

  async function coarseOrbit(clockwise) {
    const startAngle = -Math.PI / 2;
    await desktop.mouse.move(wcx + Math.cos(startAngle) * wr, wcy + Math.sin(startAngle) * wr);
    await desktop.mouse.down();
    for (let deg = 30; deg <= 420; deg += 30) {
      const turn = startAngle + ((clockwise ? 1 : -1) * deg * Math.PI) / 180;
      await desktop.mouse.move(wcx + Math.cos(turn) * wr, wcy + Math.sin(turn) * wr);
      const held = await desktop.evaluate(() => window.__KIT__.getSteerAngle());
      if (clockwise && held < -0.5) throw new Error(`CW coarse orbit flipped ${held}`);
      if (!clockwise && held > 0.5) throw new Error(`CCW coarse orbit flipped ${held}`);
    }
    const locked = await desktop.evaluate(() => ({
      steer: window.__KIT__.getSteerAngle(),
      wheel: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0'),
    }));
    await desktop.mouse.up();
    await desktop.waitForFunction(() => Math.abs(window.__KIT__.getSteerAngle()) < 0.6, null, { timeout: 3000 });
    return locked;
  }
  const ccwLock = await coarseOrbit(false);
  const cwLock = await coarseOrbit(true);
  if (!(ccwLock.steer <= -29) || !(ccwLock.wheel <= -110)) throw new Error(`CCW coarse lock ${JSON.stringify(ccwLock)}`);
  if (!(cwLock.steer >= 29) || !(cwLock.wheel >= 110)) throw new Error(`CW coarse lock ${JSON.stringify(cwLock)}`);
  results.push('360°+ coarse over-rotation stays pinned with zero sign flip');

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mobile: ${msg.text()}`);
  });
  mobile.on('pageerror', (err) => errors.push(`mobile: ${String(err)}`));
  await openApp(mobile);
  await mobile.waitForTimeout(300);
  const mobileDaylight = await sampleDaylight(mobile);
  if (!isDaylight(mobileDaylight)) throw new Error(`mobile background not daylight ${JSON.stringify(mobileDaylight)}`);
  await mobile.click('#manual-toggle');
  for (let i = 0; i < 5; i += 1) await mobile.click('#manual-next');
  const manualFit = await mobile.evaluate(() => {
    const sheet = document.querySelector('#manual-sheet')?.getBoundingClientRect();
    const cue = document.querySelector('#manual-cue')?.getBoundingClientRect();
    const link = document.querySelector('#studio-bridge a')?.getBoundingClientRect();
    const foot = document.querySelector('.manual-foot')?.getBoundingClientRect();
    const cueText = document.querySelector('#manual-cue')?.textContent ?? '';
    return { sheet, cue, link, foot, cueText, step: document.querySelector('#manual-step-num')?.textContent ?? '' };
  });
  if (manualFit.step !== 'Step 6 of 6') throw new Error(`mobile manual step ${manualFit.step}`);
  if (!manualFit.cueText.includes('Lower the pinion until its teeth meet the rack')) {
    throw new Error(`mobile manual cue ${manualFit.cueText}`);
  }
  if (!manualFit.sheet || !manualFit.cue || !manualFit.link || !manualFit.foot) {
    throw new Error(`mobile manual boxes missing ${JSON.stringify(manualFit)}`);
  }
  if (manualFit.cue.top < manualFit.sheet.top || manualFit.cue.bottom > manualFit.foot.top + 1) {
    throw new Error(`mobile manual cue clipped ${JSON.stringify(manualFit)}`);
  }
  if (
    manualFit.link.top < manualFit.sheet.top ||
    manualFit.link.bottom > manualFit.foot.top + 1 ||
    manualFit.link.left < manualFit.sheet.left ||
    manualFit.link.right > manualFit.sheet.right
  ) {
    throw new Error(`mobile studio link clipped ${JSON.stringify(manualFit)}`);
  }
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-buildbench-pr6-manual-step6-mobile.png'), type: 'png' });
  await mobile.click('#manual-toggle');
  results.push('mobile Manual Step 6/6 shows full cue and See the studio →');

  await mobile.evaluate(() => window.__KIT__.autoAssemble());
  await mobile.click('#mode-drive');
  await mobile.waitForTimeout(400);
  const mobileDrive = await mobile.evaluate(() => ({
    courseHidden: document.querySelector('#course-toggle')?.hidden ?? true,
    safetyHidden: document.querySelector('#safety-test')?.hidden ?? true,
    layout: window.__KIT__.courseScreenLayout(),
    headerBottom: document.querySelector('.top-bar')?.getBoundingClientRect().bottom ?? 0,
    hudTop: document.querySelector('#drive-hud')?.getBoundingClientRect().top ?? window.innerHeight,
  }));
  if (mobileDrive.courseHidden || mobileDrive.safetyHidden) throw new Error(`mobile drive chrome ${JSON.stringify(mobileDrive)}`);
  const top = mobileDrive.headerBottom + 4;
  const bottom = mobileDrive.hudTop - 4;
  for (const [i, cone] of mobileDrive.layout.cones.entries()) {
    if (!inBand(cone.x, 8, 382) || !inBand(cone.y, top, bottom)) {
      throw new Error(`mobile cone ${i} off-screen ${JSON.stringify({ cone, top, bottom })}`);
    }
  }
  const chalk = mobileDrive.layout.chalk;
  if (!inBand(chalk.left, 4, 386) || !inBand(chalk.right, 4, 386) || !inBand(chalk.top, top, bottom) || !inBand(chalk.bottom, top, bottom)) {
    throw new Error(`mobile figure-8 off-screen ${JSON.stringify({ chalk, top, bottom })}`);
  }
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-buildbench-pr6-drive-course-mobile.png'), type: 'png' });
  results.push('mobile Drive course cones and figure-8 are on-screen');

  async function assertCarSafe(label) {
    const snap = await mobile.evaluate(() => ({
      car: window.__KIT__.carScreenPoint(),
      pose: window.__KIT__.getPose(),
      headerBottom: document.querySelector('.top-bar')?.getBoundingClientRect().bottom ?? 0,
      consoleTop: document.querySelector('#drive-console')?.getBoundingClientRect().top ?? window.innerHeight,
    }));
    const safeTop = snap.headerBottom + 16;
    const safeBottom = snap.consoleTop - 16;
    if (!inBand(snap.car.x, 28, 362) || !inBand(snap.car.y, safeTop, safeBottom)) {
      throw new Error(`${label} car left safe band ${JSON.stringify({ ...snap, safeTop, safeBottom })}`);
    }
  }

  await mobile.keyboard.down('w');
  await mobile.keyboard.down('a');
  await mobile.waitForTimeout(2500);
  await assertCarSafe('mobile drive after 2.5s gas+left');
  await mobile.waitForTimeout(1200);
  await assertCarSafe('mobile drive after continued gas+left');
  await mobile.keyboard.up('a');
  await mobile.keyboard.up('w');
  await mobile.waitForTimeout(200);
  results.push('mobile portrait Drive keeps the car on-screen while following 1:1');

  await assertClean(mobile, 'mobile drive');
  await mobile.click('#safety-test');
  await mobile.waitForTimeout(200);
  const mobileCrashChrome = await mobile.evaluate(() => ({
    consoleHidden: document.querySelector('#drive-console')?.hidden ?? false,
    statusHidden: document.querySelector('#drive-status')?.hidden ?? false,
  }));
  if (!mobileCrashChrome.consoleHidden || !mobileCrashChrome.statusHidden) {
    throw new Error(`mobile Safety Test did not hide Drive console ${JSON.stringify(mobileCrashChrome)}`);
  }
  await waitReport(mobile);
  await assertReport(mobile, 'mobile');
  const reportBox = await mobile.locator('#crash-report').boundingBox();
  if (!reportBox || reportBox.x < 0 || reportBox.x + reportBox.width > 391) {
    throw new Error(`mobile report overflow ${JSON.stringify(reportBox)}`);
  }
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-buildbench-pr6-crash-mobile.png'), type: 'png' });
  await mobile.click('#crash-back');
  await mobile.waitForTimeout(250);
  await assertCarSafe('mobile Back to Drive');
  const mobileRestored = await mobile.evaluate(() => ({
    crash: window.__KIT__.crashActive(),
    leftovers: window.__KIT__.crashLeftovers(),
    visible: window.__KIT__.courseVisible(),
  }));
  const mobileConsoleBack = await mobile.evaluate(() => document.querySelector('#drive-console')?.hidden ?? true);
  if (mobileRestored.crash || mobileRestored.leftovers || !mobileRestored.visible || mobileConsoleBack) {
    throw new Error(`mobile crash reset ${JSON.stringify({ ...mobileRestored, mobileConsoleBack })}`);
  }
  await assertClean(mobile, 'mobile crash reset');
  results.push('mobile Safety Test report and clean reset');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} finally {
  await browser.close();
  server.close();
}
