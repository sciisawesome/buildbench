#!/usr/bin/env node
/**
 * Compose the BuildBench 1200×630 share card from public/finished-car.png.
 *
 *   node scripts/compose-og.mjs
 */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { cropCarPng } from './crop-car.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CAR = resolve(process.env.CAR ?? join(ROOT, 'public/finished-car.png'));
const OUT = resolve(process.env.OUT ?? join(ROOT, 'public/og-buildbench-car.png'));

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

if (!existsSync(CAR)) {
  throw new Error(`missing finished car render: ${CAR}`);
}

const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@500&family=Instrument+Sans:wght@400;500;600&display=swap" />
    <style>
      html, body { margin: 0; width: 1200px; height: 630px; background: #ffffff; }
      body { position: relative; overflow: hidden; }
      .brand {
        position: absolute; left: 64px; top: 48px;
        font-family: "Instrument Sans", sans-serif; font-weight: 500; font-size: 22px;
        color: #666D75;
      }
      .kicker {
        position: absolute; left: 64px; top: 214px;
        font-family: "Instrument Sans", sans-serif; font-weight: 500; font-size: 26px;
        color: #2F6690;
      }
      h1 {
        position: absolute; left: 64px; top: 250px; margin: 0;
        font-family: "Fraunces", Georgia, serif; font-weight: 500; font-size: 54px;
        line-height: 1.05; color: #111315; letter-spacing: -0.02em;
      }
      .lede {
        position: absolute; left: 64px; top: 340px; margin: 0;
        font-family: "Instrument Sans", sans-serif; font-weight: 400; font-size: 24px;
        line-height: 1.35; color: #4E555E;
      }
      .rule {
        position: absolute; left: 64px; right: 64px; top: 548px; height: 1px;
        background: #D6D9DE;
      }
      .url {
        position: absolute; right: 64px; top: 566px;
        font-family: "Instrument Sans", sans-serif; font-weight: 500; font-size: 22px;
        color: #111315;
      }
      .car {
        position: absolute; right: 36px; top: 168px; width: 530px; height: 340px;
        object-fit: contain; object-position: center;
      }
    </style>
  </head>
  <body>
    <div class="brand">Multi Potato Heads</div>
    <div class="kicker">Interactive Workbench · No. 1</div>
    <h1>How to Build a Car</h1>
    <p class="lede">Build a wooden car in 22 steps,<br />then drive it.</p>
    <div class="rule"></div>
    <div class="url">buildbench.nightlab.dev →</div>
    <img class="car" alt="" src="data:image/png;base64,CAR_PNG" />
  </body>
</html>`;

const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});
try {
  const cropPage = await browser.newPage();
  const cropped = join(mkdtempSync(join(tmpdir(), 'og-car-')), 'car.png');
  await cropCarPng(cropPage, CAR, cropped);
  await cropPage.close();
  const carB64 = readFileSync(cropped).toString('base64');
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html.replace('CAR_PNG', carB64), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT, type: 'png' });
  await page.close();
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
