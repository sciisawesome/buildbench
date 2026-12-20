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
  await assertClean(desktop, 'desktop bench');
  results.push('desktop brand and overflow');

  await desktop.evaluate(() => window.__KIT__.autoAssemble());
  await desktop.click('#mode-drive');
  await desktop.waitForTimeout(300);
  await assertTouchGuards(desktop, 'desktop drive');
  await assertClean(desktop, 'desktop drive');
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

  const leftBtn = mobile.locator('#drive-left');
  await leftBtn.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch' });
  await mobile.waitForTimeout(500);
  const held = await mobile.evaluate(() => window.__KIT__.getSteerAngle());
  await leftBtn.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch' });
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
