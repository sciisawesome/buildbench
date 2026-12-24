#!/usr/bin/env node
/**
 * Render the finished car-01 model after Instant Build.
 * Writes a 2400×1600 PNG of the seated car on Pure Daylight White.
 *
 *   QA_URL=http://127.0.0.1:4173/ node scripts/render-finished-car.mjs
 *   OUT=public/finished-car.png node scripts/render-finished-car.mjs
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const OUT = resolve(process.env.OUT ?? 'public/finished-car.png');
const WIDTH = 1200;
const HEIGHT = 800;

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const candidate of [
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function waitForKit(page) {
  await page.waitForFunction(() => window.__KIT__ && typeof window.__KIT__.setHeroCapture === 'function', null, {
    timeout: 30000,
  });
}

const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 2,
  });
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await waitForKit(page);
  const installed = await page.evaluate(() => {
    window.__KIT__.setHeroCapture(true);
    return window.__KIT__.getState().a.length;
  });
  if (installed !== 41) {
    throw new Error(`finished car is missing parts: ${installed} of 41 seated`);
  }
  const potato = await page.evaluate(() => window.__KIT__.fitAudit?.()?.potato ?? false);
  if (potato) throw new Error('finished car render includes a potato driver');
  await page.waitForTimeout(400);
  mkdirSync(dirname(OUT), { recursive: true });
  const canvas = await page.$('canvas');
  if (!canvas) throw new Error('missing workbench canvas');
  await canvas.screenshot({ path: OUT, type: 'png' });
  await page.close();
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
