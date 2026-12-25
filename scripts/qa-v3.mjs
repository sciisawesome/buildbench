#!/usr/bin/env node
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
// Screenshots go to QA_SHOT_DIR, else a qa-v3 folder in the system temp directory.
const SHOT = process.env.QA_SHOT_DIR ?? join(tmpdir(), 'qa-v3');
mkdirSync(SHOT, { recursive: true });

function fail(message) {
  throw new Error(message);
}

// CHROME_PATH wins; otherwise use an installed Chrome, otherwise Playwright's own Chromium.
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

async function launch() {
  return chromium.launch({
    executablePath: chromePath(),
    args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
  });
}

async function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return errors;
}

async function assertClean(page, errors, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (overflow) fail(`${label}: horizontal overflow`);
  const webgl = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
  });
  if (!webgl) fail(`${label}: missing WebGL canvas`);
  const bad = errors.filter((line) => !/favicon|net::ERR/i.test(line));
  if (bad.length) fail(`${label}: ${bad.join(' | ')}`);
}

async function overlapReport(page) {
  return page.evaluate(() => {
    const place = document.querySelector('#place-part')?.getBoundingClientRect();
    const nodes = [...document.querySelectorAll('#build-step, #build-caption, #step-card, #tray-cue, #spec-chip, #spec-name, #spec-note, .mount-hint, .banner, #stunt-bar, #stunt-stats, #stunt-complete')].filter((el) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.hidden || el.closest('[hidden]')) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const box = el.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return false;
      if (place && box.top >= place.bottom - 1) return false;
      return true;
    });
    const hits = [];
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        if (!a || !b || a.contains(b) || b.contains(a)) continue;
        const ab = a.getBoundingClientRect();
        const bb = b.getBoundingClientRect();
        const hit = !(ab.right < bb.left + 0.5 || ab.left > bb.right - 0.5 || ab.bottom < bb.top + 0.5 || ab.top > bb.bottom - 0.5);
        if (hit) hits.push(`${a.id || a.className} × ${b.id || b.className}`);
      }
    }
    const cards = [...document.querySelectorAll('#step-card, #spec-chip')].filter((el) => el instanceof HTMLElement && !el.hidden && getComputedStyle(el).display !== 'none');
    const placeBtn = document.querySelector('#place-part');
    return {
      hits,
      cards: cards.length,
      step: document.querySelector('#build-step')?.textContent ?? '',
      caption: document.querySelector('#build-caption')?.textContent ?? '',
      place: placeBtn?.textContent ?? '',
      placeHidden: !(placeBtn instanceof HTMLElement) || placeBtn.hidden || Boolean(placeBtn.closest('[hidden]')),
      whisperHidden: Boolean(document.querySelector('#build-whisper')?.hidden),
      cardBg: document.querySelector('#step-card') ? getComputedStyle(document.querySelector('#step-card')).backgroundColor : '',
    };
  });
}

const BUILD_TAPS = [
  'chassis',
  'chassis',
  'axle',
  'axle',
  'axle',
  'steer',
  'steer',
  'steer',
  'steer',
  'steer',
  'rack',
  'column',
  'kingpins',
  'knuckles',
  'links',
  'wheel',
  'caps',
  'caps',
  'body',
  'wheels',
  'wheels',
  'wheels',
];

async function assertStepClear(page, label) {
  const report = await overlapReport(page);
  if (report.hits.length) fail(`${label} overlap ${report.hits.join(', ')} @ ${report.step}`);
  if (report.cards !== 0) fail(`${label} card count ${report.cards}`);
  if (/Step \d+ \/ 22/.test(report.step)) fail(`${label} step line ${report.step}`);
  if (/^Place /.test(report.place) && !report.placeHidden) fail(`${label} prescribed place ${report.place}`);
  return report;
}

function boxesOverlap(a, b) {
  if (!a || !b || a.width < 1 || b.width < 1) return false;
  return !(a.right < b.left + 1 || a.left > b.right - 1 || a.bottom < b.top + 1 || a.top > b.bottom - 1);
}

async function assertDriveHud(page, label) {
  const hud = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!(el instanceof HTMLElement) || el.hidden || el.closest('[hidden]')) return null;
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    const lap = document.querySelector('#lap-chip');
    return {
      wheel: box('#steer-wheel'),
      gas: box('#drive-gas'),
      brake: box('#drive-brake'),
      drift: box('#drive-drift'),
      lap: box('#lap-chip'),
      header: box('.top-bar'),
      lapText: document.querySelector('#lap-readout')?.textContent ?? '',
      lapBg: lap ? getComputedStyle(lap).backgroundColor : '',
      world: window.__KIT__.roadSummary(),
    };
  });
  if (!/Lap \d+ · \d{2}:\d{2}\.\d/.test(hud.lapText)) fail(`${label} lap ${hud.lapText}`);
  if (hud.lapBg !== 'rgb(255, 255, 255)') fail(`${label} lap bg ${hud.lapBg}`);
  if (!hud.world.finish || hud.world.boosts !== 0) fail(`${label} markers ${JSON.stringify(hud.world)}`);
  if (hud.drift) fail(`${label} drift button still present`);
  if (!hud.brake) fail(`${label} missing brake ${JSON.stringify(hud)}`);
  const names = ['wheel', 'gas', 'brake', 'lap'];
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const left = names[i];
      const right = names[j];
      if (boxesOverlap(hud[left], hud[right])) fail(`${label} ${left} overlaps ${right}`);
    }
  }
  if (boxesOverlap(hud.lap, hud.header)) fail(`${label} lap overlaps header`);
}

async function headerRow(page) {
  return page.evaluate(() => {
    const link = document.querySelector('.brand-link')?.getBoundingClientRect();
    const tabs = document.querySelector('.mode-tabs')?.getBoundingClientRect();
    const actions = document.querySelector('.top-actions')?.getBoundingClientRect();
    const title = document.querySelector('.brand-title');
    const titleBox = title ? title.getBoundingClientRect() : null;
    const titleShown = Boolean(title && getComputedStyle(title).display !== 'none' && titleBox && titleBox.height > 2);
    return { link, tabs, actions, titleShown };
  });
}

async function desktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = await collectErrors(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  const chrome = await page.evaluate(() => ({
    brand: document.querySelector('.brand-link')?.textContent ?? '',
    tabs: [...document.querySelectorAll('.mode-tabs button')].map((btn) => btn.textContent),
  }));
  if (chrome.brand !== '← Multi Potato Heads') fail(`brand ${chrome.brand}`);
  if (chrome.tabs.join('|') !== 'Build|Drive') fail(`tabs ${chrome.tabs}`);
  const startReady = await page.evaluate(() => ({
    cue: document.querySelector('#tray-cue')?.textContent ?? '',
    frameReady: document.querySelector('[data-group="chassis"]')?.dataset.ready ?? '',
    wheelsReady: document.querySelector('[data-group="wheels"]')?.dataset.ready ?? '',
  }));
  if (startReady.frameReady !== 'true') fail(`frame not ready at start ${startReady.frameReady}`);
  if (startReady.wheelsReady !== 'false') fail(`wheels looked ready at start ${startReady.wheelsReady}`);
  if (BUILD_TAPS.length !== 22) fail(`build tap count ${BUILD_TAPS.length}`);
  for (let i = 0; i < BUILD_TAPS.length; i += 1) {
    await assertStepClear(page, `desktop step ${i + 1}`);
    const group = BUILD_TAPS[i];
    if (i === 4 || i === 15 || i === 17) {
      const before = await page.evaluate(() => window.__KIT__.mechanismSample());
      await page.click(`[data-group="${group}"]`);
      await page.waitForTimeout(80);
      await page.click(`[data-group="${group}"]`);
      await page.waitForTimeout(420);
      const after = await page.evaluate(() => window.__KIT__.mechanismSample());
      const moved = Math.abs(after.coil - before.coil) + Math.abs(after.motor - before.motor) + Math.abs(after.rackZ - before.rackZ) + Math.abs(after.knuckle - before.knuckle) + Math.abs(after.caliper - before.caliper) + Math.abs(after.shaft - before.shaft);
      if (moved < 0.02) {
        const anim = await page.evaluate(() => window.__KIT__.getAnimation());
        fail(`desktop subsystem ${i + 1} did not move ${JSON.stringify({ before, after, anim })}`);
      }
      continue;
    }
    if (i === 16) {
      await page.click('[data-group="steer"]');
      await page.waitForTimeout(500);
      const inspect = await page.evaluate(() => {
        const card = document.querySelector('#step-card')?.getBoundingClientRect();
        const caption = document.querySelector('#build-caption')?.textContent ?? '';
        const cards = [...document.querySelectorAll('#step-card, #spec-chip')].filter((el) => el instanceof HTMLElement && !el.hidden && getComputedStyle(el).display !== 'none');
        const car = window.__KIT__.intactCarScreenBox();
        const overlap = Boolean(card && !(card.right < car.left || card.left > car.right || card.bottom < car.top || card.top > car.bottom));
        return { caption, cards: cards.length, overlap, card, car };
      });
      if (inspect.cards !== 1) fail(`inspect card count ${inspect.cards}`);
      if (!/^[A-Z]/.test(inspect.caption)) fail(`inspect caption case ${inspect.caption}`);
      if (inspect.overlap) fail(`inspect card overlaps car ${JSON.stringify(inspect)}`);
      await page.screenshot({ path: `${SHOT}/qa-v41-p2-build-inspect-desktop.png` });
      await page.click('[data-group="steer"]');
      await page.waitForTimeout(80);
    }
    await page.click(`[data-group="${group}"]`);
    await page.waitForTimeout(40);
    await page.click(`[data-group="${group}"]`);
    await page.waitForTimeout(40);
  }
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 40) fail(`desktop build ended at ${built}`);
  await page.waitForTimeout(500);
  const fit = await page.evaluate(() => window.__KIT__.fitAudit());
  const mode = await page.evaluate(() => window.__KIT__.getMode());
  if (mode !== 'build') fail(`complete shot left build: ${mode}`);
  if (!fit || fit.potato) fail(`desktop potato or missing fit ${JSON.stringify(fit)}`);
  const seated = await page.evaluate(() => window.__KIT__.getState().a.includes('seat') || Boolean(document.querySelector('[data-group="seat"]')));
  if (seated) fail('desktop still has the Seat part');
  await page.screenshot({ path: `${SHOT}/qa-v41-build-complete-desktop.png` });
  await page.click('#mode-drive');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/qa-v41-p2-drive-desktop.png` });
  const world = await page.evaluate(() => window.__KIT__.roadSummary());
  if (!world.visible || !world.asphalt || !world.curb) fail(`desktop road ${JSON.stringify(world)}`);
  await assertDriveHud(page, 'desktop');
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 0));
  await page.waitForTimeout(900);
  const contact = await page.evaluate(() => window.__KIT__.roadContact());
  if (contact.length !== 4) fail(`desktop wheels ${JSON.stringify(contact)}`);
  for (const wheel of contact) {
    if (Math.abs(wheel.wheelBottomY - wheel.roadTopY) >= 0.1) fail(`desktop plant ${JSON.stringify(wheel)}`);
  }
  const speed = await page.evaluate(() => Math.abs(window.__KIT__.getPose().speed));
  if (speed < 4) fail(`desktop speed ${speed}`);
  await page.screenshot({ path: `${SHOT}/qa-v41-drive-road-desktop.png` });
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 1));
  await page.waitForFunction(() => window.__KIT__.getFall()?.phase === 'falling', null, { timeout: 20000 });
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  await page.waitForFunction(() => window.__KIT__.getFall()?.phase === 'rebuilding', null, { timeout: 20000 });
  await page.waitForFunction(() => window.__KIT__.getFall() === null, null, { timeout: 20000 });
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => ({ pose: window.__KIT__.getPose(), contact: window.__KIT__.roadContact(), lap: document.querySelector('#lap-readout')?.textContent }));
  if (Math.hypot(back.pose.x, back.pose.z) > 5) fail(`desktop restart at ${back.pose.x}, ${back.pose.z}`);
  if (back.contact.length !== 4 || back.contact.some((wheel) => Math.abs(wheel.wheelBottomY - wheel.roadTopY) >= 0.1)) fail(`desktop rebuilt car ${JSON.stringify(back.contact)}`);
  if (!/^Lap 1 · 00:00/.test(back.lap ?? '')) fail(`desktop restart lap ${back.lap}`);
  await assertClean(page, errors, 'desktop');
  await page.close();
}

async function mobile(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = await collectErrors(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  await page.evaluate(() => window.__KIT__.resetBench());
  for (let i = 0; i < 15; i += 1) {
    await assertStepClear(page, `mobile step ${i + 1}`);
    if (i === 14) break;
    await page.click(`[data-group="${BUILD_TAPS[i]}"]`);
    await page.waitForTimeout(30);
    await page.click(`[data-group="${BUILD_TAPS[i]}"]`);
    await page.waitForTimeout(30);
  }
  const step15 = await overlapReport(page);
  if (/Step \d+ \/ 22/.test(step15.step)) fail(`mobile step 15 line ${step15.step}`);
  if (step15.hits.length) fail(`mobile step 15 overlap ${step15.hits.join(', ')}`);
  if (step15.cards !== 0) fail(`mobile card count ${step15.cards}`);
  const row = await headerRow(page);
  if (row.titleShown) fail('mobile title still on a second row');
  const tops = [row.link?.top, row.tabs?.top, row.actions?.top].filter((n) => Number.isFinite(n));
  if (Math.max(...tops) - Math.min(...tops) > 14) fail(`mobile header not one row ${JSON.stringify(row)}`);
  const boxes = [row.link, row.tabs, row.actions].filter(Boolean);
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const hit = !(a.right < b.left + 1 || a.left > b.right - 1 || a.bottom < b.top + 1 || a.top > b.bottom - 1);
      if (hit) fail(`mobile header overlap ${JSON.stringify(row)}`);
    }
  }
  await page.screenshot({ path: `${SHOT}/qa-v41-build-step15-mobile.png` });
  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/qa-v41-p2-drive-mobile.png` });
  const layout = await page.evaluate(() => {
    const wheel = document.querySelector('#steer-wheel')?.getBoundingClientRect();
    const gas = document.querySelector('#drive-gas')?.getBoundingClientRect();
    const brake = document.querySelector('#drive-brake')?.getBoundingClientRect();
    return { wheel, gas, brake, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  if (layout.overflow) fail('mobile drive overflow');
  if (!layout.wheel || !layout.gas || !layout.brake) fail(`mobile controls ${JSON.stringify(layout)}`);
  await assertDriveHud(page, 'mobile');
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 0));
  await page.waitForTimeout(700);
  const contact = await page.evaluate(() => window.__KIT__.roadContact());
  for (const wheel of contact) {
    if (Math.abs(wheel.wheelBottomY - wheel.roadTopY) >= 0.1) fail(`mobile plant ${JSON.stringify(wheel)}`);
  }
  const fit = await page.evaluate(() => window.__KIT__.fitAudit());
  if (!fit || fit.potato) fail(`mobile potato ${JSON.stringify(fit)}`);
  await page.screenshot({ path: `${SHOT}/qa-v41-drive-road-mobile.png` });
  await assertClean(page, errors, 'mobile');
  await page.close();
}

const browser = await launch();
try {
  await desktop(browser);
  await mobile(browser);
  console.log('qa-v3 passed');
} finally {
  await browser.close();
}
