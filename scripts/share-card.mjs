#!/usr/bin/env node
/**
 * Draws public/og-buildbench-car.png from the real car, so the picture people see when the link is shared matches the site.
 * Run it again whenever the car's shape or colors change.
 *
 *   npm run build && npx vite preview --port 4173
 *   npm run share-card
 */
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const OUT = process.env.OUT ?? 'public/og-buildbench-car.png';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  await page.evaluate(() => {
    window.__KIT__.instantBuild();
    window.__KIT__.enterDrive();
    document.querySelector('#chrome-root').style.display = 'none';
    // From the rear corner, with the car at the start line and right of the words.
    window.__KIT__.setInspectCamera([-270, 150, -180], [45, 10, -108], true);
    document.body.insertAdjacentHTML(
      'beforeend',
      `<style>
        .share { position: fixed; inset: 0; color: #111315; pointer-events: none; }
        .share > * { position: absolute; left: 72px; margin: 0; }
        .share img { top: 48px; left: 64px; height: 60px; }
        .share .maker { top: 118px; font: 400 26px var(--title-font); }
        .share .number { top: 214px; font: 500 28px var(--font); color: #666d75; }
        .share h1 { top: 252px; font: 400 76px/1.12 var(--title-font); }
      </style>
      <div class="share">
        <img src="notanegg.png" alt="" />
        <p class="maker">Notanegg</p>
        <p class="number">No. 1</p>
        <h1>How to<br />Build a Car</h1>
      </div>`,
    );
  });
  await page.evaluate(() => document.fonts.ready);
  const seated = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (seated !== 40) throw new Error(`the car is missing parts: ${seated} of 40`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT });
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
