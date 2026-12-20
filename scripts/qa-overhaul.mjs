#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4178;
const SHOT_DIRS = ['/cursor/stores/bot/buildbench-qa', '/opt/cursor/artifacts'];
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

function saveShot(page, name) {
  for (const dir of SHOT_DIRS) mkdirSync(dir, { recursive: true });
  const primary = join(SHOT_DIRS[0], name);
  return page.screenshot({ path: primary, type: 'png' }).then(() => {
    copyFileSync(primary, join(SHOT_DIRS[1], name));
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  const response = await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  if (!response || !response.ok()) throw new Error('BuildBench page did not load');
  await page.evaluate(() => localStorage.removeItem('buildbench-car-01'));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__ && document.querySelector('#viewport canvas'));
  await page.evaluate(() => window.__KIT__.resetBench());
  await page.waitForTimeout(400);

  await saveShot(page, 'buildbench-qa-workbench.png');
  results.push('workbench screenshot');

  for (const id of ['#mode-bench', '#mode-tune', '#mode-drive', '#reset-bench', '#manual-toggle']) {
    await page.click(id);
    await page.waitForTimeout(180);
  }
  await page.click('#manual-toggle');
  await page.click('#mode-bench');
  results.push('primary buttons clicked');

  await page.evaluate(() => window.__KIT__.resetBench());
  await page.click('#manual-toggle');
  await page.waitForTimeout(200);
  const manual = await page.evaluate(() => {
    const sheet = document.querySelector('#manual-sheet');
    const box = sheet?.getBoundingClientRect();
    return {
      open: window.__KIT__.isManualOpen(),
      hidden: sheet?.hidden ?? true,
      width: box?.width ?? 0,
      look: window.__KIT__.getLookTarget(),
    };
  });
  if (!manual.open || manual.hidden) throw new Error('Manual did not open');
  if (Math.abs(manual.width - 360) > 8) throw new Error(`Manual width ${manual.width} != 360`);
  await saveShot(page, 'buildbench-qa-manual-open.png');
  await page.click('#manual-next');
  await page.waitForTimeout(120);
  const afterNext = await page.evaluate(() => document.querySelector('#manual-step-num')?.textContent ?? '');
  if (!/02/.test(afterNext)) throw new Error(`Manual Next did not advance: ${afterNext}`);
  await page.click('#manual-prev');
  await page.waitForTimeout(120);
  const afterPrev = await page.evaluate(() => document.querySelector('#manual-step-num')?.textContent ?? '');
  if (!/01/.test(afterPrev)) throw new Error(`Manual Prev did not return: ${afterPrev}`);
  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.waitForTimeout(550);
  await saveShot(page, 'buildbench-qa-manual-open.png');
  await page.click('#manual-toggle');
  results.push('manual open, pan, next/prev');

  await page.evaluate(() => window.__KIT__.resetBench());
  await page.waitForTimeout(550);
  await page.click('[data-group="chassis"]');
  await page.evaluate(() => window.__KIT__.seatSelected());
  await page.waitForTimeout(200);
  const chassisOn = await page.evaluate(() => window.__KIT__.getState().a.includes('chassis'));
  if (!chassisOn) throw new Error('click-from-dock placement failed');

  const chassisScreen = await page.evaluate(() => window.__KIT__.partScreenPoint('chassis'));
  if (!chassisScreen) throw new Error('chassis screen point missing');
  await page.mouse.click(chassisScreen.x, chassisScreen.y);
  await page.waitForTimeout(120);
  const inspected = await page.evaluate(() => ({
    id: window.__KIT__.getInspected(),
    installed: window.__KIT__.getState().a.includes('chassis'),
    chip: !document.querySelector('#spec-chip')?.hidden,
  }));
  if (!inspected.installed) throw new Error('clicking an installed part removed it');
  if (inspected.id !== 'chassis' || !inspected.chip) throw new Error('click-to-inspect chip missing');

  await page.evaluate(() => {
    window.__KIT__.pickPart('rear-axle');
    window.__KIT__.seatSelected();
  });
  await page.waitForTimeout(220);
  const axleOn = await page.evaluate(() => window.__KIT__.getState().a.includes('rear-axle'));
  if (!axleOn) throw new Error('rear axle did not seat');
  const axleScreen = await page.evaluate(() => window.__KIT__.partScreenPoint('rear-axle'));
  if (axleScreen) await page.mouse.click(axleScreen.x, axleScreen.y);
  await page.waitForTimeout(160);
  const axleInspected = await page.evaluate(() => window.__KIT__.getInspected());
  if (axleInspected !== 'rear-axle') throw new Error(`axle inspect missed: ${axleInspected} at ${JSON.stringify(axleScreen)}`);
  const stillOn = await page.evaluate(() => window.__KIT__.getState().a.includes('rear-axle'));
  if (!stillOn) throw new Error('inspect click removed the rear axle');
  await page.click('#spec-remove');
  const removed = await page.evaluate(() => window.__KIT__.getState().a.includes('rear-axle'));
  if (removed) throw new Error('Remove did not unseat the inspected part');
  results.push('placement, inspect, remove');

  const dock = await page.locator('[data-group="axle"]').boundingBox();
  const seat = await page.evaluate(() => {
    window.__KIT__.pickPart('rear-axle');
    return window.__KIT__.portScreenPoint('chassis.rear-bearing-l');
  });
  if (dock && seat) {
    await page.mouse.move(dock.x + dock.width / 2, dock.y + dock.height / 2);
    await page.mouse.down();
    await page.mouse.move(seat.x, seat.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(200);
  }
  const draggedOn = await page.evaluate(() => window.__KIT__.getState().a.includes('rear-axle'));
  if (!draggedOn) throw new Error('dock drag did not seat the rear axle');
  results.push('dock drag seated rear axle');

  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.evaluate(() => {
    window.__KIT__.previewSteer(30);
    window.__KIT__.inspect('steering');
  });
  await page.waitForTimeout(400);
  await saveShot(page, 'qa-pass2-steering-closeup.png');
  await page.evaluate(() => window.__KIT__.previewSteer(0));
  await page.evaluate(() => window.__KIT__.closeup());
  await page.waitForTimeout(600);
  await saveShot(page, 'buildbench-qa-closeup-car.png');

  await page.click('#mode-drive');
  await page.waitForTimeout(300);
  await saveShot(page, 'buildbench-qa-drive-mode.png');

  const arrowPrevented = await page.evaluate(() => {
    let prevented = false;
    const probe = (event) => {
      if (event.key === 'ArrowRight' || event.key === ' ') prevented = event.defaultPrevented;
    };
    window.addEventListener('keydown', probe);
    return new Promise((resolve) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      window.removeEventListener('keydown', probe);
      resolve(prevented);
    });
  });
  if (!arrowPrevented) throw new Error('Drive ArrowRight did not preventDefault');

  await page.keyboard.down('d');
  await page.waitForTimeout(80);
  const early = await page.evaluate(() => window.__KIT__.getSteerAngle());
  await page.waitForTimeout(220);
  const later = await page.evaluate(() => window.__KIT__.getSteerAngle());
  await page.keyboard.up('d');
  if (!(later > early && later < 30)) throw new Error(`steering ramp missing: ${early} -> ${later}`);

  await page.evaluate(() => {
    window.__KIT__.enterDrive();
    window.__KIT__.setDriveInput(1, 0);
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(420);
  await page.keyboard.up('w');
  const driven = await page.evaluate(() => {
    const pose = window.__KIT__.getPose();
    const nose = window.__KIT__.getNoseForward();
    const spin = window.__KIT__.getWheelSpinZ('wheel-rl');
    return { pose, nose, spin };
  });
  if (!(driven.pose.travel > 0)) throw new Error('W did not advance the car');
  const dist = Math.hypot(driven.pose.x, driven.pose.z) || 1;
  const align = (driven.pose.x / dist) * driven.nose.x + (driven.pose.z / dist) * driven.nose.z;
  if (!(align > 0.7)) throw new Error(`heading not aligned with nose (${align})`);
  if (!(driven.spin < 0)) throw new Error(`forward wheel spin sign wrong: ${driven.spin}`);

  await page.keyboard.down('s');
  await page.waitForTimeout(280);
  await page.keyboard.up('s');
  results.push('drive keys, ramp, heading, spin');

  if (errors.length) throw new Error(`console/page errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} finally {
  await browser.close();
  server.close();
}
