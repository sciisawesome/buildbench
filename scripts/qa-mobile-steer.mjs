#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4188;
const SHOT_DIRS = ['/cursor/stores/bot/buildbench-mobile-qa', '/opt/cursor/artifacts'];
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

async function saveShot(page, name) {
  for (const dir of SHOT_DIRS) mkdirSync(dir, { recursive: true });
  const primary = join(SHOT_DIRS[0], name);
  await page.screenshot({ path: primary, type: 'png' });
  copyFileSync(primary, join(SHOT_DIRS[1], name));
}

async function assertClean(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${label}: horizontal overflow ${overflow}px`);
}

async function assertTouchGuards(page, label) {
  const report = await page.evaluate(() => {
    const ids = ['#drive-left', '#drive-go', '#drive-brake', '#drive-right', '#steer-bar', '.steer-track'];
    return ids.map((selector) => {
      const el = document.querySelector(selector);
      const style = el ? getComputedStyle(el) : null;
      return {
        selector,
        userSelect: style?.userSelect ?? '',
        webkitUserSelect: style?.webkitUserSelect ?? '',
        touchCallout: style?.webkitTouchCallout ?? style?.getPropertyValue('-webkit-touch-callout') ?? '',
        touchAction: style?.touchAction ?? '',
      };
    });
  });
  for (const item of report) {
    if (item.userSelect !== 'none' && item.webkitUserSelect !== 'none') {
      throw new Error(`${label}: ${item.selector} user-select is ${item.userSelect}`);
    }
    if (item.touchCallout && item.touchCallout !== 'none') {
      throw new Error(`${label}: ${item.selector} -webkit-touch-callout is ${item.touchCallout}`);
    }
    if (item.touchAction !== 'none') {
      throw new Error(`${label}: ${item.selector} touch-action is ${item.touchAction}`);
    }
  }
}

async function openApp(page) {
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('buildbench-car-01'));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__ && document.querySelector('#viewport canvas'));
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
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  desktop.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`desktop: ${msg.text()}`);
  });
  desktop.on('pageerror', (err) => errors.push(`desktop: ${String(err)}`));
  await openApp(desktop);

  const brand = await desktop.evaluate(() => {
    const link = document.querySelector('.brand-link');
    return { text: link?.textContent ?? '', href: link?.getAttribute('href') ?? '', title: document.title };
  });
  if (brand.text !== '← Multi Potato Studio') throw new Error(`brand text ${brand.text}`);
  if (brand.href !== 'https://nightlab.dev') throw new Error(`brand href ${brand.href}`);
  if (brand.title !== 'How to Build a Car — Multi Potato Studio') throw new Error(`desktop title ${brand.title}`);
  const desktopViewport = await desktop.evaluate(() => document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '');
  if (!/maximum-scale=1/.test(desktopViewport) || !/user-scalable=no/.test(desktopViewport)) {
    throw new Error(`desktop viewport meta ${desktopViewport}`);
  }
  await assertClean(desktop, 'desktop bench');
  results.push('desktop brand and overflow');

  await desktop.evaluate(() => {
    localStorage.removeItem('buildbench-car-01');
    window.__KIT__.resetBench();
  });
  await desktop.waitForTimeout(250);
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
    const slot = await desktop.locator(`[data-group="${groupId}"]`).boundingBox();
    if (!slot) throw new Error(`missing tray slot ${groupId}`);
    await desktop.locator(`[data-group="${groupId}"]`).scrollIntoViewIfNeeded();
    const liveSlot = await desktop.locator(`[data-group="${groupId}"]`).boundingBox();
    if (!liveSlot) throw new Error(`missing live tray slot ${groupId}`);
    await desktop.mouse.move(liveSlot.x + liveSlot.width / 2, liveSlot.y + liveSlot.height / 2);
    await desktop.mouse.down();
    await desktop.mouse.move(liveSlot.x + liveSlot.width / 2 + 12, liveSlot.y + liveSlot.height / 2 - 18, { steps: 3 });
    await desktop.waitForTimeout(60);
    const seat = await desktop.evaluate((id) => window.__KIT__.portScreenPoint(id), seatId);
    if (!seat) throw new Error(`missing seat ${seatId} for ${partId}`);
    await desktop.mouse.move(seat.x, seat.y, { steps: 10 });
    await desktop.mouse.up();
    await desktop.waitForTimeout(80);
    const on = await desktop.evaluate((id) => window.__KIT__.getState().a.includes(id), partId);
    if (!on) throw new Error(`dock-drag did not seat ${partId} on ${seatId}`);
    seated += 1;
  }
  if (seated !== 20) throw new Error(`desktop dock-drag seated ${seated}/20`);
  results.push(`desktop dock-drag seated ${seated}/20`);

  await desktop.evaluate(() => window.__KIT__.resetBench());
  await desktop.waitForTimeout(200);
  const chassisSlot = await desktop.locator('[data-group="chassis"]').boundingBox();
  const chassisSeat = await desktop.evaluate(() => window.__KIT__.portScreenPoint('workbench'));
  if (!chassisSlot || !chassisSeat) throw new Error('chassis drag setup missing');
  await desktop.mouse.move(chassisSlot.x + chassisSlot.width / 2, chassisSlot.y + chassisSlot.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(chassisSeat.x, chassisSeat.y, { steps: 8 });
  await desktop.mouse.up();
  await desktop.waitForTimeout(80);
  await desktop.click('[data-group="axle"]');
  await desktop.waitForTimeout(80);
  const axleSeat = await desktop.evaluate(() => window.__KIT__.portScreenPoint('chassis.rear-bearing-l'));
  if (!axleSeat) throw new Error('rear axle seat missing');
  await desktop.mouse.click(axleSeat.x, axleSeat.y);
  await desktop.waitForTimeout(80);
  const clickSeat = await desktop.evaluate(() => ({
    axle: window.__KIT__.getState().a.includes('rear-axle'),
    inspected: window.__KIT__.getInspected(),
    chip: !document.querySelector('#spec-chip')?.hidden,
  }));
  if (!clickSeat.axle) throw new Error('click-to-seat did not seat the rear axle');
  if (clickSeat.inspected === 'chassis' || clickSeat.chip) {
    throw new Error(`click-to-seat opened inspect instead: ${JSON.stringify(clickSeat)}`);
  }
  results.push('desktop click-to-seat beats chassis inspect');

  await desktop.evaluate(() => {
    window.__KIT__.resetBench();
    window.__KIT__.enterDrive();
  });
  await desktop.waitForTimeout(200);
  const desktopEmpty = await desktop.evaluate(() => {
    const hint = document.querySelector('#mount-hint');
    const status = document.querySelector('#drive-status');
    const touch = document.querySelector('.drive-touch');
    const hintBox = hint?.getBoundingClientRect();
    const statusBox = status && !status.hidden ? status.getBoundingClientRect() : null;
    return {
      hint: window.__KIT__.getHint(),
      statusHidden: status?.hidden ?? false,
      touchHidden: touch?.hidden ?? false,
      overlap: Boolean(hintBox && statusBox && !(hintBox.bottom < statusBox.top || hintBox.top > statusBox.bottom)),
    };
  });
  if (desktopEmpty.hint !== 'Finish assembling the car on Bench to drive it.') {
    throw new Error(`desktop empty drive hint ${desktopEmpty.hint}`);
  }
  if (!desktopEmpty.statusHidden || !desktopEmpty.touchHidden || desktopEmpty.overlap) {
    throw new Error(`desktop empty drive overlap ${JSON.stringify(desktopEmpty)}`);
  }
  results.push('desktop empty drive message');

  await desktop.evaluate(() => window.__KIT__.autoAssemble());
  await desktop.click('#mode-drive');
  await desktop.waitForTimeout(300);
  await assertTouchGuards(desktop, 'desktop drive');
  await assertClean(desktop, 'desktop drive');
  const desktopNose = await desktop.evaluate(() => {
    const front = window.__KIT__.partScreenPoint('wheel-fl');
    const rear = window.__KIT__.partScreenPoint('wheel-rl');
    return { front, rear };
  });
  if (!desktopNose.front || !desktopNose.rear || !(desktopNose.front.y < desktopNose.rear.y - 12)) {
    throw new Error(`desktop Drive nose is not pointing up: ${JSON.stringify(desktopNose)}`);
  }
  results.push('desktop drive touch guards');

  await desktop.evaluate(() => {
    window.__KIT__.enterDrive();
    window.__KIT__.setDriveInput(0, -1);
  });
  await desktop.waitForFunction(() => window.__KIT__.getSteerAngle() <= -29.5);
  const leftState = await desktop.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
    pose: window.__KIT__.getPose(),
  }));
  if (!(leftState.steer < 0)) throw new Error(`left hold steer ${leftState.steer}`);
  await desktop.evaluate(() => window.__KIT__.overhead());
  await desktop.waitForTimeout(200);
  await saveShot(desktop, 'qa-drive-steer-left.png');
  results.push('overhead left lock');

  await desktop.evaluate(() => window.__KIT__.setDriveInput(0, 1));
  await desktop.waitForFunction(() => window.__KIT__.getSteerAngle() >= 29.5);
  const rightState = await desktop.evaluate(() => ({
    steer: window.__KIT__.getSteerAngle(),
  }));
  if (!(rightState.steer > 0)) throw new Error(`right hold steer ${rightState.steer}`);
  await desktop.evaluate(() => window.__KIT__.overhead());
  await desktop.waitForTimeout(200);
  await saveShot(desktop, 'qa-drive-steer-right.png');
  results.push('overhead right lock');

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mobile: ${msg.text()}`);
  });
  mobile.on('pageerror', (err) => errors.push(`mobile: ${String(err)}`));
  await openApp(mobile);
  const mobileBrand = await mobile.evaluate(() => document.querySelector('.brand-link')?.textContent ?? '');
  if (mobileBrand !== '← Multi Potato Studio') throw new Error(`mobile brand text ${mobileBrand}`);
  const mobileTitle = await mobile.title();
  if (mobileTitle !== 'How to Build a Car — Multi Potato Studio') throw new Error(`mobile title ${mobileTitle}`);
  const mobileViewport = await mobile.evaluate(() => document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '');
  if (!/maximum-scale=1/.test(mobileViewport) || !/user-scalable=no/.test(mobileViewport)) {
    throw new Error(`mobile viewport meta ${mobileViewport}`);
  }
  await mobile.evaluate(() => window.__KIT__.resetBench());
  await mobile.waitForTimeout(400);
  await assertClean(mobile, 'mobile bench');
  const framed = await mobile.evaluate(() => window.__KIT__.chassisScreenBox());
  if (!(framed.left >= 12 && framed.right <= 378)) {
    throw new Error(`Step 1 chassis cropped on 390px: ${JSON.stringify(framed)}`);
  }
  await saveShot(mobile, 'qa-mobile-390-framed.png');
  results.push('mobile 390 chassis framing');

  const trayAction = await mobile.evaluate(() => getComputedStyle(document.querySelector('.parts-row')).touchAction);
  if (trayAction !== 'pan-x') throw new Error(`mobile parts tray touch-action ${trayAction}`);
  const strip = await mobile.locator('.parts-row').boundingBox();
  if (!strip) throw new Error('mobile parts strip missing');
  const beforeScroll = await mobile.evaluate(() => document.querySelector('.parts-row')?.scrollLeft ?? 0);
  const touch = await mobile.context().newCDPSession(mobile);
  const swipeY = strip.y + strip.height / 2;
  const swipeStartX = strip.x + strip.width - 28;
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: swipeStartX, y: swipeY }],
  });
  for (let i = 1; i <= 10; i += 1) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: swipeStartX - i * 20, y: swipeY }],
    });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForTimeout(220);
  const afterSwipe = await mobile.evaluate(() => ({
    scrollLeft: document.querySelector('.parts-row')?.scrollLeft ?? 0,
    hint: window.__KIT__.getHint(),
    installed: window.__KIT__.getState().a.length,
  }));
  if (!(afterSwipe.scrollLeft > beforeScroll + 8)) {
    throw new Error(`parts strip did not scroll: ${beforeScroll} -> ${afterSwipe.scrollLeft}`);
  }
  if (afterSwipe.installed !== 0) throw new Error('swipe seated a part');
  if (/Seat the|Slide this piece|Lay the chassis first/i.test(afterSwipe.hint) && !/Select Chassis/i.test(afterSwipe.hint)) {
    throw new Error(`swipe picked a part: ${afterSwipe.hint}`);
  }
  results.push('mobile parts strip swipe without pick');

  await mobile.evaluate(() => {
    window.__KIT__.resetBench();
    const row = document.querySelector('.parts-row');
    if (row) row.scrollLeft = 0;
  });
  await mobile.click('[data-group="chassis"]');
  await mobile.waitForTimeout(420);
  const selectedFrame = await mobile.evaluate(() => window.__KIT__.chassisScreenBox());
  if (!(selectedFrame.left >= 8 && selectedFrame.right <= 382)) {
    throw new Error(`selected chassis cropped on 390px: ${JSON.stringify(selectedFrame)}`);
  }
  const placeUi = await mobile.evaluate(() => {
    const line = document.querySelector('#place-fallback');
    const btn = document.querySelector('#place-part');
    const box = btn?.getBoundingClientRect();
    return {
      hidden: line?.hidden ?? true,
      text: line?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      height: box?.height ?? 0,
    };
  });
  if (placeUi.hidden) throw new Error('place fallback hidden after selecting chassis');
  if (!/Tap the outline · or Place Chassis →/.test(placeUi.text)) {
    throw new Error(`place fallback text ${placeUi.text}`);
  }
  if (placeUi.height < 44) throw new Error(`place button height ${placeUi.height}`);
  await saveShot(mobile, 'qa-mobile-bench-place.png');
  await mobile.click('#place-part');
  await mobile.waitForTimeout(220);
  const chassisSeated = await mobile.evaluate(() => window.__KIT__.getState().a.includes('chassis'));
  if (!chassisSeated) throw new Error('Place Chassis did not seat the chassis');
  results.push('mobile place fallback seats chassis');

  await mobile.evaluate(() => {
    window.__KIT__.resetBench();
    window.__KIT__.enterDrive();
  });
  await mobile.waitForTimeout(220);
  const emptyDrive = await mobile.evaluate(() => {
    const hint = document.querySelector('#mount-hint');
    const status = document.querySelector('#drive-status');
    const touch = document.querySelector('.drive-touch');
    const hintBox = hint?.getBoundingClientRect();
    const statusBox = status && !status.hidden ? status.getBoundingClientRect() : null;
    const touchBox = touch && !touch.hidden ? touch.getBoundingClientRect() : null;
    const overlaps = (a, b) => Boolean(a && b && !(a.bottom < b.top || a.top > b.bottom || a.right < b.left || a.left > b.right));
    return {
      hint: window.__KIT__.getHint(),
      statusHidden: status?.hidden ?? false,
      touchHidden: touch?.hidden ?? false,
      overlap: overlaps(hintBox, statusBox) || overlaps(hintBox, touchBox),
    };
  });
  if (emptyDrive.hint !== 'Finish assembling the car on Bench to drive it.') {
    throw new Error(`unbuilt drive hint ${emptyDrive.hint}`);
  }
  if (!emptyDrive.statusHidden || !emptyDrive.touchHidden || emptyDrive.overlap) {
    throw new Error(`mobile empty drive overlap ${JSON.stringify(emptyDrive)}`);
  }
  await saveShot(mobile, 'qa-mobile-empty-drive.png');
  results.push('mobile unbuilt drive message');

  await mobile.evaluate(() => window.__KIT__.enterBench());
  await mobile.click('#manual-toggle');
  await mobile.waitForTimeout(160);
  for (let i = 0; i < 4; i += 1) {
    await mobile.click('#manual-next');
    await mobile.waitForTimeout(80);
  }
  const manualTitle = await mobile.evaluate(() => document.querySelector('#manual-title')?.textContent ?? '');
  if (manualTitle !== 'Slide in the rack and tie-rods') throw new Error(`manual step 5 title ${manualTitle}`);
  await mobile.click('#manual-close');
  results.push('manual step 5 tie-rods title');

  await mobile.evaluate(() => window.__KIT__.resetBench());
  await mobile.waitForTimeout(160);
  const canvas = await mobile.locator('#viewport canvas').boundingBox();
  if (!canvas) throw new Error('mobile canvas missing');
  await mobile.mouse.move(canvas.x + 40, canvas.y + 220);
  await mobile.mouse.down();
  await mobile.mouse.move(canvas.x + 120, canvas.y + 260, { steps: 8 });
  await mobile.mouse.up();
  await mobile.waitForTimeout(120);
  const reframeVisible = await mobile.evaluate(() => !document.querySelector('#reframe-cam')?.hidden);
  if (!reframeVisible) throw new Error('Reframe did not appear after camera move');
  await mobile.click('#reframe-cam');
  await mobile.waitForTimeout(80);
  const reframeHidden = await mobile.evaluate(() => document.querySelector('#reframe-cam')?.hidden ?? false);
  if (!reframeHidden) throw new Error('Reframe stayed visible after clicking Reframe');
  results.push('mobile reframe hides at default');

  await mobile.evaluate(() => {
    window.__KIT__.resetBench();
    const row = document.querySelector('.parts-row');
    if (row) row.scrollLeft = 0;
  });
  await mobile.click('[data-group="chassis"]');
  await mobile.waitForTimeout(200);
  const outline = await mobile.evaluate(() => window.__KIT__.portScreenPoint('workbench'));
  if (!outline) throw new Error('mobile chassis outline missing');
  await mobile.touchscreen.tap(outline.x, outline.y);
  await mobile.waitForTimeout(160);
  const tappedSeat = await mobile.evaluate(() => window.__KIT__.getState().a.includes('chassis'));
  if (!tappedSeat) throw new Error('mobile touch tap on outline did not seat chassis');
  results.push('mobile touch tap seats chassis');

  await mobile.click('#mode-tune');
  await mobile.waitForTimeout(280);
  const tuneFit = await mobile.evaluate(() => {
    const sheet = document.querySelector('#tune-sheet');
    const reset = document.querySelector('#tune-reset')?.getBoundingClientRect();
    const drive = document.querySelector('#tune-drive')?.getBoundingClientRect();
    const close = document.querySelector('#tune-close')?.getBoundingClientRect();
    const box = sheet?.getBoundingClientRect();
    return {
      hidden: sheet?.hidden ?? true,
      sheetBottom: box?.bottom ?? 0,
      resetBottom: reset?.bottom ?? 0,
      driveBottom: drive?.bottom ?? 0,
      closeTop: close?.top ?? 0,
      viewH: window.innerHeight,
    };
  });
  if (tuneFit.hidden) throw new Error('tune sheet hidden');
  if (tuneFit.resetBottom > tuneFit.viewH + 1 || tuneFit.driveBottom > tuneFit.viewH + 1) {
    throw new Error(`tune footer clipped: ${JSON.stringify(tuneFit)}`);
  }
  if (tuneFit.closeTop < 0) throw new Error('tune Close clipped');
  await saveShot(mobile, 'qa-mobile-tune-sheet.png');
  results.push('mobile tune sheet footer visible');

  await mobile.evaluate(() => window.__KIT__.autoAssemble());
  await mobile.waitForTimeout(300);
  const assembled = await mobile.evaluate(() => window.__KIT__.chassisScreenBox());
  if (!(assembled.left >= 8 && assembled.right <= 382)) {
    throw new Error(`assembled car cropped on 390px: ${JSON.stringify(assembled)}`);
  }
  results.push('mobile assembled car framing');
  await mobile.click('#mode-drive');
  await mobile.waitForTimeout(300);
  await assertTouchGuards(mobile, 'mobile drive');
  await assertClean(mobile, 'mobile drive');
  const driveUi = await mobile.evaluate(() => {
    const hint = document.querySelector('.drive-hints')?.textContent ?? '';
    const ids = ['#drive-left', '#drive-go', '#drive-brake', '#drive-right'];
    const buttons = ids.map((id) => {
      const box = document.querySelector(id)?.getBoundingClientRect();
      return { id, w: box?.width ?? 0, h: box?.height ?? 0 };
    });
    const front = window.__KIT__.partScreenPoint('wheel-fl');
    const rear = window.__KIT__.partScreenPoint('wheel-rl');
    return { hint, buttons, front, rear };
  });
  if (driveUi.hint !== 'Hold to steer or drive') throw new Error(`drive hint ${driveUi.hint}`);
  for (const button of driveUi.buttons) {
    if (button.w < 56 || button.h < 48) throw new Error(`${button.id} is ${button.w}x${button.h}`);
  }
  if (!driveUi.front || !driveUi.rear || !(driveUi.front.y < driveUi.rear.y - 12)) {
    throw new Error(`mobile Drive nose is not pointing up: ${JSON.stringify(driveUi)}`);
  }
  await saveShot(mobile, 'qa-mobile-drive-controls.png');
  results.push('mobile drive controls and nose-up camera');

  const leftBtn = mobile.locator('#drive-left');
  const leftBox = await leftBtn.boundingBox();
  if (!leftBox) throw new Error('mobile left drive button missing');
  await mobile.mouse.move(leftBox.x + leftBox.width / 2, leftBox.y + leftBox.height / 2);
  await mobile.mouse.down();
  try {
    await mobile.waitForFunction(() => window.__KIT__.getSteerAngle() < 0, null, { timeout: 4000 });
  } catch {
    const held = await mobile.evaluate(() => ({
      steer: window.__KIT__.getSteerAngle(),
      driving: window.__KIT__.isDriving(),
      mode: window.__KIT__.getMode(),
    }));
    await mobile.mouse.up();
    throw new Error(`mobile left hold did not steer left: ${JSON.stringify(held)}`);
  }
  const held = await mobile.evaluate(() => window.__KIT__.getSteerAngle());
  await mobile.mouse.up();
  if (!(held < 0)) throw new Error(`mobile left hold did not steer left: ${held}`);
  results.push('mobile drive guards and left hold');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, results, errors, error: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
