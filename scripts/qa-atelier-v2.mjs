#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = 4182;
const SHOT_DIRS = ['/cursor/stores/bot/buildbench-atelier-v2-qa', '/opt/cursor/artifacts'];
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

const server = serve();
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'],
});

const errors = [];
const results = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('buildbench-car-01'));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__ && document.querySelector('#viewport canvas'));
  await page.waitForTimeout(400);

  const chrome = await page.evaluate(() => ({
    title: document.querySelector('.brand-title')?.textContent ?? '',
    pills: document.querySelectorAll('.mode-pill, .ready-pill, .quiet-btn').length,
    dockBg: getComputedStyle(document.querySelector('#parts-dock')).backgroundColor,
    canvas: (() => {
      const canvas = document.querySelector('#viewport canvas');
      return { w: canvas?.clientWidth ?? 0, h: canvas?.clientHeight ?? 0 };
    })(),
  }));
  if (!/How to Build a Car/.test(chrome.title)) throw new Error(`title missing: ${chrome.title}`);
  if (chrome.canvas.w < 1400 || chrome.canvas.h < 800) throw new Error(`canvas not full bleed: ${JSON.stringify(chrome.canvas)}`);

  await page.click('#manual-toggle');
  await page.waitForTimeout(280);
  const manualOpen = await page.evaluate(() => !document.querySelector('#manual-sheet')?.hidden);
  if (!manualOpen) throw new Error('manual did not open');
  await assertClean(page, 'bench open');
  await saveShot(page, 'buildbench-v2-bench-open.png');
  results.push('desktop bench manual open');

  await page.click('#manual-toggle');
  await page.waitForTimeout(280);
  await assertClean(page, 'bench closed');
  await saveShot(page, 'buildbench-v2-bench-closed.png');
  results.push('desktop bench manual closed');

  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.waitForTimeout(400);
  await page.click('#mode-tune');
  await page.waitForTimeout(400);
  const tuneOpen = await page.evaluate(() => !document.querySelector('#tune-sheet')?.hidden);
  if (!tuneOpen) throw new Error('tune sheet did not open');
  await assertClean(page, 'tune');
  await saveShot(page, 'buildbench-v2-tune.png');
  results.push('desktop tune');

  await page.click('#mode-drive');
  await page.waitForTimeout(400);
  const driveOpen = await page.evaluate(() => !document.querySelector('#drive-hud')?.hidden);
  if (!driveOpen) throw new Error('drive HUD hidden');
  await page.keyboard.down('w');
  await page.waitForTimeout(350);
  await page.keyboard.up('w');
  await assertClean(page, 'drive');
  await saveShot(page, 'buildbench-v2-drive.png');
  results.push('desktop drive');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__KIT__.enterBench());
  await page.evaluate(() => window.__KIT__.resetBench());
  await page.waitForTimeout(400);
  await assertClean(page, 'mobile');
  const mobileOverflow = await page.evaluate(() => {
    const parts = document.querySelector('#parts-dock');
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      partsRight: parts ? parts.getBoundingClientRect().right : 0,
    };
  });
  if (mobileOverflow.page > 1) throw new Error(`mobile page overflow ${mobileOverflow.page}`);
  await saveShot(page, 'buildbench-v2-mobile-390.png');
  results.push('mobile 390');

  if (errors.length) throw new Error(`console/page errors: ${errors.join(' | ')}`);
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, results, errors, error: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
