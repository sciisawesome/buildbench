#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4177;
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

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const path of candidates) {
    if (path && existsSync(path)) return path;
  }
  throw new Error('Chrome not found');
}

const server = serve();
const browser = await puppeteer.launch({
  executablePath: chromePath(),
  headless: true,
  args: [
    '--no-sandbox',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
  ],
});

const errors = [];
const thirdParty = [];

try {
  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(`http://127.0.0.1:${PORT}/`) && !url.startsWith('data:')) {
      thirdParty.push(url);
    }
  });

  await page.setViewport({ width: 1440, height: 900 });
  const response = await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  if (!response || !response.ok()) throw new Error('BuildBench page did not load');
  await page.evaluate(() => localStorage.removeItem('buildbench-car-01'));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__KIT__ && document.querySelector('#viewport canvas'));

  const pixels = await page.evaluate(() => {
    const canvas = window.__KIT__.canvas();
    const probe = document.createElement('canvas');
    probe.width = canvas.width;
    probe.height = canvas.height;
    const ctx = probe.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
    let painted = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i] !== 251 || data[i + 1] !== 247 || data[i + 2] !== 238) painted += 1;
    }
    return painted;
  });
  if (pixels < 20) throw new Error('canvas looked blank');

  await page.evaluate(() => window.__KIT__.resetBench());
  const unboxed = await page.evaluate(() => window.__KIT__.unboxedCount());
  if (unboxed !== 20) throw new Error(`expected unboxed kit, remaining ${unboxed}`);

  await page.evaluate(() => window.__KIT__.openManual(true));
  const manualVisible = await page.evaluate(() => !document.querySelector('#manual-sheet')?.hidden);
  if (!manualVisible) throw new Error('IKEA manual did not open');
  const inventory = await page.evaluate(() => document.querySelectorAll('#manual-inventory .inventory-item').length);
  const steps = await page.evaluate(() => document.querySelectorAll('#manual-steps .manual-step').length);
  const bubbles = await page.evaluate(() => document.querySelectorAll('#manual-sheet .manual-callout-bubble').length);
  if (inventory < 8) throw new Error('manual inventory is incomplete');
  if (steps < 7) throw new Error('manual is missing cumulative steps');
  if (bubbles < 3) throw new Error('manual is missing magnifying callouts');
  const isoBox = await page.evaluate(() => document.querySelector('#manual-steps .iso-frame')?.getAttribute('viewBox'));
  if (isoBox !== '0 0 320 185') throw new Error(`manual isometric frame is ${isoBox}`);
  const calloutArt = await page.evaluate(() => document.querySelectorAll('#manual-sheet .manual-callout-bubble svg circle, #manual-sheet .manual-callout-bubble svg path').length);
  if (calloutArt < 6) throw new Error('manual callouts are missing mechanical drawings');
  const manualText = await page.evaluate(() => document.querySelector('#manual-sheet')?.textContent ?? '');
  if (/drive unit|drive tower|spur gear pair/i.test(manualText)) throw new Error('manual still mentions the drive tower');
  await page.evaluate(() => window.__KIT__.openManual(false));

  const explained = await page.evaluate(() => window.__KIT__.explainPart('link-l'));
  if (!/Tie-rod link \(L\).*pivots at both ends/i.test(explained)) throw new Error(`part explainer missing: ${explained}`);
  await page.evaluate(() => window.__KIT__.pickPart('rack'));
  await page.evaluate(() => window.__KIT__.seatPart('rack', 'workbench'));
  const hint = await page.evaluate(() => window.__KIT__.getHint());
  if (!/chassis|seat|cannot|guide/i.test(hint)) throw new Error(`freeform hint missing: ${hint}`);

  await page.evaluate(() => window.__KIT__.pickPart('wheel-rl'));
  await page.evaluate(() => window.__KIT__.seatSelected());
  const blocked = await page.evaluate(() => window.__KIT__.getHint());
  if (!/rear axle/i.test(blocked)) throw new Error(`dependency feedback missing: ${blocked}`);
  await page.evaluate(() => window.__KIT__.pickPart('chassis'));
  const chassisSeat = await page.evaluate(() => window.__KIT__.portScreenPoint('workbench'));
  if (!chassisSeat) throw new Error('chassis seat cue missing');
  await page.evaluate(() => window.__KIT__.seatPart('chassis', 'workbench'));
  await page.evaluate(() => window.__KIT__.inspect('chassis'));
  await page.evaluate(() => window.__KIT__.pickPart('rear-axle'));
  const journal = await page.evaluate(() => window.__KIT__.seatWorld('chassis.rear-bearing-l'));
  if (!journal || Math.abs(journal[1] - 18) > 0.6 || Math.abs(journal[2] + 21) > 0.8) {
    throw new Error(`rear axle seat ring is off the journal: ${JSON.stringify(journal)}`);
  }
  await page.evaluate(() => window.__KIT__.seatSelected());
  await new Promise((resolve) => setTimeout(resolve, 320));
  const axleSeated = await page.evaluate(() => window.__KIT__.getState().a.includes('rear-axle'));
  if (!axleSeated) throw new Error('2-click animated seat did not install the rear axle');
  const placed = await page.evaluate(() => window.__KIT__.getState().a);
  if (!placed.includes('chassis')) throw new Error('chassis did not seat on the assembly mat');

  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 0));
  await new Promise((resolve) => setTimeout(resolve, 350));
  const incomplete = await page.evaluate(() => ({
    mode: window.__KIT__.getMode(),
    note: window.__KIT__.getNote(),
    driving: window.__KIT__.isDriving(),
  }));
  if (incomplete.mode !== 'drive' || !incomplete.driving) throw new Error('Drive mode did not start');
  if (!/missing|drag|roll|axle|wheel/i.test(incomplete.note)) {
    throw new Error(`incomplete drive note missing: ${incomplete.note}`);
  }
  await page.evaluate(() => window.__KIT__.enterBench());

  await page.evaluate(() => window.__KIT__.autoAssemble());
  const assembled = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (assembled !== 20) throw new Error(`Auto-assemble left ${assembled} parts`);
  const kitBits = await page.evaluate(() => window.__KIT__.getState().a);
  if (!kitBits.includes('steer-pinion') || !kitBits.includes('rack') || !kitBits.includes('link-l') || !kitBits.includes('link-r')) {
    throw new Error('assembled car is missing pinion, rack, or links');
  }
  if (kitBits.includes('drive-unit')) throw new Error('drive tower is still on the car');
  const desktopPads = await page.evaluate(() => {
    const hud = document.querySelector('#drive-hud');
    const keys = document.querySelector('#drive-keys');
    return {
      hudHidden: hud ? getComputedStyle(hud).display === 'none' || hud.hidden : true,
      keysText: keys?.textContent ?? '',
    };
  });
  if (!/push/.test(desktopPads.keysText) || !/steer/.test(desktopPads.keysText) || !/reverse/.test(desktopPads.keysText)) {
    throw new Error('desktop push hint missing');
  }

  await page.evaluate(() => window.__KIT__.enterDrive());
  const desktopDriveUi = await page.evaluate(() => {
    const hud = document.querySelector('#drive-hud');
    const keys = document.querySelector('#drive-keys');
    const giant = [...document.querySelectorAll('#drive-hud button')].some((btn) => {
      const style = getComputedStyle(btn);
      return style.display !== 'none' && btn.getBoundingClientRect().width > 180;
    });
    return {
      hudDisplay: hud ? getComputedStyle(hud).display : 'missing',
      keysHidden: keys?.hidden ?? true,
      giant,
    };
  });
  if (desktopDriveUi.hudDisplay !== 'none') throw new Error('desktop drive still shows touch pads');
  if (desktopDriveUi.keysHidden) throw new Error('desktop push hint is hidden');
  if (desktopDriveUi.giant) throw new Error('desktop still shows giant drive buttons');
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 1));
  await new Promise((resolve) => setTimeout(resolve, 700));
  await page.keyboard.up('w');
  await page.keyboard.up('d');
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  const pushed = await page.evaluate(() => window.__KIT__.getPose());
  await new Promise((resolve) => setTimeout(resolve, 280));
  const driven = await page.evaluate(() => ({
    travel: window.__KIT__.getPose().travel,
    speed: window.__KIT__.getPose().speed,
    tracks: window.__KIT__.trackCount(),
    yaw: window.__KIT__.getPose().yaw,
  }));
  if (!(driven.travel > pushed.travel)) throw new Error('car did not coast after the push');
  if (!(driven.speed < pushed.speed)) throw new Error('coasting car did not slow down');
  if (!(driven.travel > 0)) throw new Error('free drive did not advance');
  if (!(driven.tracks > 4)) throw new Error('tire tracks were not drawn');
  if (!(Math.abs(driven.yaw) > 0)) throw new Error('steer input did not yaw the car');
  await page.evaluate(() => window.__KIT__.enterBench());

  await page.evaluate(() => window.__KIT__.resetBench());
  const reset = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (reset !== 0) throw new Error('Reset bench did not clear the car');

  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.evaluate(() => {
    window.__KIT__.setParam('wheelbase', 120);
    window.__KIT__.setParam('steerInput', 20);
  });
  const after = await page.evaluate(() => window.__KIT__.getMotion().readouts.turnRadiusMm);
  if (!(after > 247)) throw new Error(`wheelbase slider did not widen turn radius (${after})`);

  const encoded = await page.evaluate(() => window.__KIT__.encode());
  await page.goto(`http://127.0.0.1:${PORT}/${encoded}`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__KIT__);
  const restored = await page.evaluate(() => window.__KIT__.getState());
  if (restored.p.wheelbase !== 120 || restored.a.length !== 20) {
    throw new Error('share hash did not restore state');
  }

  await page.goto(`http://127.0.0.1:${PORT}/#v=1&b=%%%bad%%%`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__KIT__);
  const fallback = await page.evaluate(() => window.__KIT__.getState());
  if (fallback.p.wheelbase !== 90) throw new Error('corrupt hash did not fall back');

  if (errors.length) throw new Error(`console errors:\n${errors.join('\n')}`);
  if (thirdParty.length) throw new Error(`third-party requests:\n${thirdParty.join('\n')}`);
  console.log('smoke passed');
} finally {
  await browser.close();
  server.close();
}
