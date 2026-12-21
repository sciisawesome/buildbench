#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4194;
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

async function svgWheelBox(page) {
  const box = await page.locator('.steer-wheel-svg').boundingBox();
  if (!box) throw new Error('steering wheel SVG missing');
  return box;
}

async function waitSteerSettled(page) {
  await page.waitForFunction(
    () =>
      Math.abs(window.__KIT__.getSteerAngle()) < 0.6 &&
      Math.abs(Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0')) < 2,
    null,
    { timeout: 2000 },
  );
}

async function slideWheel(page, start, dx, dy = 0) {
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 12 });
  await page.waitForTimeout(60);
  const held = await page.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
    wheelDeg: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0'),
  }));
  await page.mouse.up();
  await waitSteerSettled(page);
  return held;
}

function clockPoint(cx, cy, radius, hours) {
  const angle = ((hours % 12) / 12) * Math.PI * 2 - Math.PI / 2;
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

async function orbitFrom(page, hours, degrees, clockwise) {
  const svg = await svgWheelBox(page);
  const cx = svg.x + svg.width / 2;
  const cy = svg.y + svg.height / 2;
  const radius = svg.width / 2 - 2;
  const start = clockPoint(cx, cy, radius, hours);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const steps = Math.max(10, Math.round(degrees / 8));
  const startTurn = ((hours % 12) / 12) * Math.PI * 2;
  const sweep = ((clockwise ? 1 : -1) * degrees * Math.PI) / 180;
  for (let i = 1; i <= steps; i += 1) {
    const turn = startTurn + (sweep * i) / steps;
    const angle = turn - Math.PI / 2;
    await page.mouse.move(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }
  await page.waitForTimeout(60);
  const held = await page.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
    wheelDeg: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0'),
  }));
  await page.mouse.up();
  await waitSteerSettled(page);
  return held;
}

async function assertFullLock(label, held, sign) {
  if (sign < 0) {
    if (!(held.steer <= -25) || !(held.wheelDeg <= -100)) {
      throw new Error(`${label} missed negative lock ${JSON.stringify(held)}`);
    }
  } else if (!(held.steer >= 25) || !(held.wheelDeg >= 100)) {
    throw new Error(`${label} missed positive lock ${JSON.stringify(held)}`);
  }
}

async function assertGestureSigns(page, label) {
  const svg = await svgWheelBox(page);
  const cx = svg.x + svg.width / 2;
  const cy = svg.y + svg.height / 2;
  const radius = svg.width / 2 - 2;
  const slides = [
    ['hub centre', { x: cx, y: cy }],
    ['hub +6x', { x: cx + 6, y: cy }],
    ['hub -6x', { x: cx - 6, y: cy }],
    ['hub +8y', { x: cx, y: cy + 8 }],
    ['12 o clock', clockPoint(cx, cy, radius, 12)],
    ['3 o clock', clockPoint(cx, cy, radius, 3)],
    ['9 o clock', clockPoint(cx, cy, radius, 9)],
    ['6 o clock', clockPoint(cx, cy, radius, 6)],
    ['4:30', clockPoint(cx, cy, radius, 4.5)],
    ['7:30', clockPoint(cx, cy, radius, 7.5)],
  ];
  for (const [name, start] of slides) {
    const left = await slideWheel(page, start, -72);
    const right = await slideWheel(page, start, 72);
    if (!(left.steer <= -25) || !(left.wheelDeg < 0) || !(right.steer >= 25) || !(right.wheelDeg > 0)) {
      throw new Error(`${label} ${name} horizontal slide inverted ${JSON.stringify({ left, right })}`);
    }
  }

  const sixCcw40 = await orbitFrom(page, 6, 40, false);
  if (!(sixCcw40.steer <= -9) || !(sixCcw40.wheelDeg < 0)) {
    throw new Error(`${label} 6 o'clock 40° CCW inverted ${JSON.stringify(sixCcw40)}`);
  }
  assertFullLock(`${label} 6 o'clock 120° CCW`, await orbitFrom(page, 6, 120, false), -1);
  assertFullLock(`${label} 6 o'clock 120° CW`, await orbitFrom(page, 6, 120, true), 1);

  for (const hours of [12, 3, 9]) {
    assertFullLock(`${label} ${hours} o'clock 120° CCW`, await orbitFrom(page, hours, 120, false), -1);
    assertFullLock(`${label} ${hours} o'clock 120° CW`, await orbitFrom(page, hours, 120, true), 1);
    assertFullLock(`${label} ${hours} o'clock 400° CCW`, await orbitFrom(page, hours, 400, false), -1);
    assertFullLock(`${label} ${hours} o'clock 400° CW`, await orbitFrom(page, hours, 400, true), 1);
  }
}

async function driveChrome(page) {
  return page.evaluate(() => {
    const hud = document.querySelector('#drive-hud');
    const wheel = document.querySelector('#steer-wheel');
    const brake = document.querySelector('#drive-brake');
    const gas = document.querySelector('#drive-gas');
    const status = document.querySelector('#drive-status');
    const hints = document.querySelector('.drive-hints');
    const consoleEl = document.querySelector('#drive-console');
    return {
      hudHidden: hud?.hidden ?? true,
      consoleHidden: consoleEl?.hidden ?? true,
      statusHidden: status?.hidden ?? true,
      hintsHidden: hints?.hidden ?? true,
      hintsText: hints?.textContent ?? '',
      statusText: status?.textContent ?? '',
      oldSlider: Boolean(document.querySelector('#steer-bar, .steer-track, .steer-bar')),
      oldButtons: ['#drive-left', '#drive-right', '#drive-go'].some((id) => document.querySelector(id)),
      oldCopy: /(?:^|\s)(Drive|←|→)(?:\s|$)/.test(document.querySelector('.drive-console')?.textContent ?? ''),
      wheel: Boolean(wheel),
      brake: Boolean(brake),
      gas: Boolean(gas),
      wheelDeg: Number(wheel?.dataset.wheelDeg ?? '0'),
      gasPressed: gas?.getAttribute('data-pressed') === 'true',
      brakePressed: brake?.getAttribute('data-pressed') === 'true',
      boxes: {
        wheel: wheel?.getBoundingClientRect() ?? null,
        brake: brake?.getBoundingClientRect() ?? null,
        gas: gas?.getBoundingClientRect() ?? null,
        status: status && !status.hidden ? status.getBoundingClientRect() : null,
        hints: hints && !hints.hidden ? hints.getBoundingClientRect() : null,
        steerLabel: wheel?.querySelector('.drive-micro')?.getBoundingClientRect() ?? null,
        brakeLabel: brake?.querySelector('.drive-micro')?.getBoundingClientRect() ?? null,
        gasLabel: gas?.querySelector('.drive-micro')?.getBoundingClientRect() ?? null,
      },
    };
  });
}

const server = serve();
const browser = await chromium.launch({
  executablePath: existsSync('/usr/local/bin/google-chrome') ? '/usr/local/bin/google-chrome' : undefined,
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

  const seated = await dockDragAssemble(desktop);
  results.push(`desktop dock-drag seated ${seated}/20`);

  await desktop.evaluate(() => {
    window.__KIT__.resetBench();
    window.__KIT__.enterDrive();
  });
  await desktop.waitForTimeout(200);
  const desktopEmpty = await desktop.evaluate(() => {
    const hint = document.querySelector('#mount-hint');
    const status = document.querySelector('#drive-status');
    const consoleEl = document.querySelector('#drive-console');
    const hintBox = hint?.getBoundingClientRect();
    const statusBox = status && !status.hidden ? status.getBoundingClientRect() : null;
    const consoleBox = consoleEl && !consoleEl.hidden ? consoleEl.getBoundingClientRect() : null;
    return {
      hint: window.__KIT__.getHint(),
      statusHidden: status?.hidden ?? false,
      consoleHidden: consoleEl?.hidden ?? false,
      overlap: Boolean(
        hintBox &&
          ((statusBox && !(hintBox.bottom < statusBox.top || hintBox.top > statusBox.bottom)) ||
            (consoleBox && !(hintBox.bottom < consoleBox.top || hintBox.top > consoleBox.bottom))),
      ),
    };
  });
  if (desktopEmpty.hint !== 'Finish assembling the car on Bench to drive it.') {
    throw new Error(`desktop empty drive hint ${desktopEmpty.hint}`);
  }
  if (!desktopEmpty.statusHidden || !desktopEmpty.consoleHidden || desktopEmpty.overlap) {
    throw new Error(`desktop empty drive overlap ${JSON.stringify(desktopEmpty)}`);
  }
  results.push('desktop empty drive hides console and telemetry');

  await desktop.evaluate(() => window.__KIT__.autoAssemble());
  await desktop.click('#mode-drive');
  await desktop.waitForTimeout(300);
  await assertClean(desktop, 'desktop drive');
  const desktopUi = await driveChrome(desktop);
  if (desktopUi.hudHidden || desktopUi.consoleHidden || !desktopUi.wheel || !desktopUi.brake || !desktopUi.gas) {
    throw new Error(`desktop drive console missing ${JSON.stringify(desktopUi)}`);
  }
  if (desktopUi.oldSlider || desktopUi.oldButtons) {
    throw new Error(`old drive controls still present ${JSON.stringify(desktopUi)}`);
  }
  if (desktopUi.hintsHidden || !/Drag wheel/.test(desktopUi.hintsText) || !/Space to brake/.test(desktopUi.hintsText)) {
    throw new Error(`desktop keyboard hint missing ${desktopUi.hintsText}`);
  }
  const desktopGap = (desktopUi.boxes.brake?.left ?? 0) - (desktopUi.boxes.wheel?.right ?? 0);
  if (desktopGap < 36) throw new Error(`desktop wheel/pedal gap ${desktopGap}`);
  results.push('desktop birch wheel, brake, and gas render');

  const desktopSvg = await svgWheelBox(desktop);
  if (Math.abs(desktopSvg.width - 112) > 1.5 || Math.abs(desktopSvg.height - 112) > 1.5) {
    throw new Error(`desktop SVG wheel size ${desktopSvg.width}x${desktopSvg.height}`);
  }
  await assertGestureSigns(desktop, 'desktop');
  results.push('desktop hub/rim slides, circular lock, and 112px wheel');

  await desktop.keyboard.down('w');
  await desktop.keyboard.down('d');
  await desktop.waitForFunction(
    () =>
      Math.abs(window.__KIT__.getPose().speed) / 1000 > 0.1 &&
      window.__KIT__.getSteerAngle() > 2 &&
      Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0') > 8 &&
      document.querySelector('#drive-gas')?.getAttribute('data-pressed') === 'true',
    null,
    { timeout: 5000 },
  );
  const keyed = await desktop.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
    speed: Math.abs(window.__KIT__.getPose().speed) / 1000,
    wheelDeg: Number(document.querySelector('#steer-wheel')?.dataset.wheelDeg ?? '0'),
    gasPressed: document.querySelector('#drive-gas')?.getAttribute('data-pressed') === 'true',
  }));
  if (!keyed.gasPressed) throw new Error('desktop W did not depress Gas');
  if (!(keyed.wheelDeg > 8) || !(keyed.steer > 2)) {
    throw new Error(`desktop D did not turn wheel clockwise ${JSON.stringify(keyed)}`);
  }
  if (!(keyed.speed > 0.1)) throw new Error(`desktop W+D speed ${keyed.speed}`);
  await desktop.screenshot({ path: join(SHOT_DIR, 'qa-drive-v2-desktop.png'), type: 'png' });
  await desktop.keyboard.down(' ');
  await desktop.waitForTimeout(80);
  const braking = await desktop.evaluate(() => document.querySelector('#drive-brake')?.getAttribute('data-pressed') === 'true');
  if (!braking) throw new Error('desktop Space did not depress Brake');
  await desktop.keyboard.up(' ');
  await desktop.keyboard.up('w');
  await desktop.keyboard.up('d');
  await desktop.waitForTimeout(360);
  results.push('desktop W+D gas/steer and Space brake');
  await assertClean(desktop, 'desktop drive after input');

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mobile: ${msg.text()}`);
  });
  mobile.on('pageerror', (err) => errors.push(`mobile: ${String(err)}`));
  await openApp(mobile);
  await mobile.evaluate(() => {
    window.__KIT__.resetBench();
    window.__KIT__.enterDrive();
  });
  await mobile.waitForTimeout(250);
  const mobileEmpty = await mobile.evaluate(() => {
    const hint = document.querySelector('#mount-hint');
    const status = document.querySelector('#drive-status');
    const consoleEl = document.querySelector('#drive-console');
    const hintBox = hint?.getBoundingClientRect();
    const statusBox = status && !status.hidden ? status.getBoundingClientRect() : null;
    const consoleBox = consoleEl && !consoleEl.hidden ? consoleEl.getBoundingClientRect() : null;
    return {
      hint: window.__KIT__.getHint(),
      statusHidden: status?.hidden ?? false,
      consoleHidden: consoleEl?.hidden ?? false,
      overlap: Boolean(
        hintBox &&
          ((statusBox && !(hintBox.bottom < statusBox.top || hintBox.top > statusBox.bottom)) ||
            (consoleBox && !(hintBox.bottom < consoleBox.top || hintBox.top > consoleBox.bottom))),
      ),
    };
  });
  if (mobileEmpty.hint !== 'Finish assembling the car on Bench to drive it.') {
    throw new Error(`mobile empty drive hint ${mobileEmpty.hint}`);
  }
  if (!mobileEmpty.statusHidden || !mobileEmpty.consoleHidden || mobileEmpty.overlap) {
    throw new Error(`mobile empty drive overlap ${JSON.stringify(mobileEmpty)}`);
  }
  results.push('mobile empty drive hides console and telemetry');

  await mobile.evaluate(() => window.__KIT__.autoAssemble());
  await mobile.click('#mode-drive');
  await mobile.waitForTimeout(300);
  await assertClean(mobile, 'mobile drive');
  const mobileUi = await driveChrome(mobile);
  if (mobileUi.consoleHidden || !mobileUi.wheel || !mobileUi.brake || !mobileUi.gas) {
    throw new Error(`mobile drive console missing ${JSON.stringify(mobileUi)}`);
  }
  if (!mobileUi.hintsHidden) throw new Error(`mobile keyboard hint still visible ${mobileUi.hintsText}`);
  const wheelLeft = mobileUi.boxes.wheel?.left ?? 999;
  const gasRight = mobileUi.boxes.gas?.right ?? 0;
  const statusBottom = mobileUi.boxes.status?.bottom ?? 999;
  const consoleTop = Math.min(mobileUi.boxes.wheel?.top ?? 0, mobileUi.boxes.gas?.top ?? 0);
  if (wheelLeft > 40) throw new Error(`mobile wheel not bottom-left ${wheelLeft}`);
  if (gasRight < 350) throw new Error(`mobile pedals not bottom-right ${gasRight}`);
  if (!(statusBottom <= consoleTop + 2)) {
    throw new Error(`mobile telemetry not above controls ${JSON.stringify(mobileUi.boxes)}`);
  }
  const labelSpread = Math.max(
    Math.abs((mobileUi.boxes.steerLabel?.bottom ?? 0) - (mobileUi.boxes.brakeLabel?.bottom ?? 0)),
    Math.abs((mobileUi.boxes.steerLabel?.bottom ?? 0) - (mobileUi.boxes.gasLabel?.bottom ?? 0)),
  );
  if (labelSpread > 3) throw new Error(`mobile micro-label baseline spread ${labelSpread}`);
  results.push('mobile wheel left, pedals right, telemetry above, no keyboard hint');

  const mobileSvg = await svgWheelBox(mobile);
  if (Math.abs(mobileSvg.width - 104) > 1.5 || Math.abs(mobileSvg.height - 104) > 1.5) {
    throw new Error(`mobile SVG wheel size ${mobileSvg.width}x${mobileSvg.height}`);
  }
  const mobileHit = await mobile.locator('#steer-wheel').boundingBox();
  if (!mobileHit || mobileHit.width < 120) throw new Error(`mobile wheel hit zone ${mobileHit?.width}`);
  await assertGestureSigns(mobile, 'mobile');
  results.push('mobile hub/rim slides, circular lock, and 104px wheel');

  const multi = await mobile.evaluate(async () => {
    const wheel = document.querySelector('#steer-wheel');
    const gas = document.querySelector('#drive-gas');
    if (!wheel || !gas) throw new Error('mobile controls missing');
    const wheelBox = wheel.getBoundingClientRect();
    const gasBox = gas.getBoundingClientRect();
    const fire = (target, type, pointerId, x, y) => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === 1,
          clientX: x,
          clientY: y,
          buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        }),
      );
    };
    const wheelX = wheelBox.left + wheelBox.width / 2;
    const wheelY = wheelBox.top + 16;
    const gasX = gasBox.left + gasBox.width / 2;
    const gasY = gasBox.top + gasBox.height / 2;
    fire(wheel, 'pointerdown', 1, wheelX, wheelY);
    fire(gas, 'pointerdown', 2, gasX, gasY);
    for (let i = 1; i <= 8; i += 1) {
      fire(window, 'pointermove', 1, wheelX + i * 9, wheelY + 2);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    const holdStarted = performance.now();
    while (performance.now() - holdStarted < 5000) {
      const speed = Math.abs(window.__KIT__.getPose().speed) / 1000;
      if (window.__KIT__.getSteerAngle() > 8 && speed > 0.1) break;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    const held = {
      steer: window.__KIT__.getSteerAngle(),
      speed: Math.abs(window.__KIT__.getPose().speed) / 1000,
      wheelDeg: Number(wheel.dataset.wheelDeg ?? '0'),
      gasPressed: gas.getAttribute('data-pressed') === 'true',
    };
    fire(window, 'pointerup', 1, wheelX + 72, wheelY + 2);
    fire(window, 'pointerup', 2, gasX, gasY);
    const releaseStarted = performance.now();
    while (performance.now() - releaseStarted < 1600) {
      const settled =
        Math.abs(window.__KIT__.getSteerAngle()) < 0.8 &&
        Math.abs(Number(wheel.dataset.wheelDeg ?? '0')) < 3 &&
        gas.getAttribute('data-pressed') !== 'true';
      if (settled) break;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    const released = {
      steer: window.__KIT__.getSteerAngle(),
      gasPressed: gas.getAttribute('data-pressed') === 'true',
      wheelDeg: Number(wheel.dataset.wheelDeg ?? '0'),
    };
    return { held, released };
  });
  if (!(multi.held.steer > 8) || !(multi.held.wheelDeg > 30)) {
    throw new Error(`mobile multi-touch steer failed ${JSON.stringify(multi)}`);
  }
  if (!multi.held.gasPressed || !(multi.held.speed > 0.1)) {
    throw new Error(`mobile multi-touch gas failed ${JSON.stringify(multi)}`);
  }
  if (multi.released.gasPressed || Math.abs(multi.released.steer) > 0.8 || Math.abs(multi.released.wheelDeg) > 3) {
    throw new Error(`mobile multi-touch release failed ${JSON.stringify(multi)}`);
  }
  results.push('mobile simultaneous wheel drag and gas hold');

  await mobile.evaluate(async () => {
    const wheel = document.querySelector('#steer-wheel');
    const gas = document.querySelector('#drive-gas');
    const wheelBox = wheel.getBoundingClientRect();
    const gasBox = gas.getBoundingClientRect();
    const fire = (target, type, pointerId, x, y) => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === 1,
          clientX: x,
          clientY: y,
          buttons: type === 'pointerup' ? 0 : 1,
        }),
      );
    };
    const wheelX = wheelBox.left + wheelBox.width / 2;
    const wheelY = wheelBox.top + 16;
    fire(wheel, 'pointerdown', 1, wheelX, wheelY);
    fire(gas, 'pointerdown', 2, gasBox.left + gasBox.width / 2, gasBox.top + gasBox.height / 2);
    fire(window, 'pointermove', 1, wheelX + 70, wheelY + 2);
  });
  await mobile.waitForTimeout(220);
  await mobile.screenshot({ path: join(SHOT_DIR, 'qa-drive-v2-mobile.png'), type: 'png' });
  await mobile.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, pointerType: 'touch' }));
  });
  await assertClean(mobile, 'mobile drive after input');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, results, errors, error: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
