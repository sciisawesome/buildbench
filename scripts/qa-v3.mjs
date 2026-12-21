#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.QA_URL ?? 'http://127.0.0.1:4173/';
const SHOT = '/opt/cursor/artifacts';
mkdirSync(SHOT, { recursive: true });

function fail(message) {
  throw new Error(message);
}

async function launch() {
  return chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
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
  if (errors.length) fail(`${label}: ${errors.join(' | ')}`);
}

async function desktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = await collectErrors(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  const chrome = await page.evaluate(() => ({
    brand: document.querySelector('.brand-link')?.textContent ?? '',
    manual: Boolean(document.querySelector('#manual-toggle, #manual-sheet, .manual-sheet')),
    tabs: [...document.querySelectorAll('.mode-tabs button')].map((btn) => btn.textContent),
    whisper: document.querySelector('#build-step')?.textContent ?? '',
    place: document.querySelector('#place-part')?.textContent ?? '',
    placeH: document.querySelector('#place-part')?.getBoundingClientRect().height ?? 0,
  }));
  if (chrome.brand !== '← Multi Potato Heads') fail(`brand ${chrome.brand}`);
  if (chrome.manual) fail('manual still present');
  if (chrome.tabs.join('|') !== 'Build|Tune|Stunt|Lab') fail(`tabs ${chrome.tabs}`);
  if (!/1 \/ 20/.test(chrome.whisper)) fail(`whisper ${chrome.whisper}`);
  if (chrome.placeH < 48) fail(`place button ${chrome.placeH}`);

  for (let i = 0; i < 8; i += 1) {
    await page.click('#place-part');
    await page.waitForTimeout(40);
  }
  await page.screenshot({ path: `${SHOT}/qa-v3-build-desktop.png` });
  for (let i = 0; i < 12; i += 1) {
    await page.click('#place-part');
    await page.waitForTimeout(40);
  }
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 20) fail(`desktop build ended at ${built}`);

  await page.evaluate(() => window.__KIT__.resetBench());
  await page.click('#instant-build');
  await page.waitForTimeout(200);
  const unlocked = await page.evaluate(() => ({
    stunt: !document.querySelector('#mode-stunt')?.disabled,
    lab: !document.querySelector('#mode-lab')?.disabled,
    count: window.__KIT__.getState().a.length,
  }));
  if (!unlocked.stunt || !unlocked.lab || unlocked.count !== 20) fail(`instant build ${JSON.stringify(unlocked)}`);

  await page.click('#mode-stunt');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 0));
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  await page.screenshot({ path: `${SHOT}/qa-v3-stunt-desktop.png` });

  const wheel = await page.locator('#steer-wheel').boundingBox();
  const gas = await page.locator('#drive-gas').boundingBox();
  if (!wheel || !gas) fail('missing stunt controls');
  await page.mouse.move(wheel.x + wheel.width / 2, wheel.y + wheel.height / 2);
  await page.mouse.down();
  await page.mouse.move(wheel.x + wheel.width / 2 + 38, wheel.y + wheel.height / 2);
  await page.mouse.up();

  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(200);
  const crashUi = await page.evaluate(() => ({
    bar: !document.querySelector('#stunt-bar')?.hidden,
    leaked: window.__KIT__.crashLeftovers(),
  }));
  if (!crashUi.bar) fail('yard-sale bar missing');
  await page.click('#reassemble');
  await page.waitForTimeout(150);
  const restored = await page.evaluate(() => window.__KIT__.crashLeftovers());
  if (restored !== 0) fail(`leaked meshes after reassemble: ${restored}`);

  await page.click('#mode-lab');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOT}/qa-v3-lab-desktop.png` });
  await page.evaluate(() => window.__KIT__.setLabLevers({ rpm: 11800, wind: 0.95, ballast: 24 }));
  await page.waitForTimeout(1200);
  const cert = await page.evaluate(() => ({
    hidden: document.querySelector('#lab-cert')?.hidden,
    header: document.querySelector('.cert-kicker')?.textContent ?? '',
    part: document.querySelector('#cert-part')?.textContent ?? '',
  }));
  if (cert.hidden) fail('destruction certificate missing');
  if (!cert.header.includes('MULTI POTATO HEADS · DESTRUCTION CERTIFICATE')) fail(`cert header ${cert.header}`);
  await page.screenshot({ path: `${SHOT}/qa-v3-lab-cert.png` });
  await page.click('#lab-rebuild');
  await page.waitForTimeout(150);

  await page.evaluate(() => window.__KIT__.setHeroCapture(true));
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOT}/roadster-hero-v3.png` });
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
  for (let i = 0; i < 20; i += 1) {
    await page.click('#place-part');
    await page.waitForTimeout(30);
  }
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 20) fail(`mobile build ended at ${built}`);
  await page.click('#mode-stunt');
  await page.waitForTimeout(250);
  const layout = await page.evaluate(() => {
    const wheel = document.querySelector('#steer-wheel')?.getBoundingClientRect();
    const gas = document.querySelector('#drive-gas')?.getBoundingClientRect();
    const brake = document.querySelector('#drive-brake')?.getBoundingClientRect();
    return { wheel, gas, brake, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  if (layout.overflow) fail('mobile overflow');
  if (!layout.wheel || layout.wheel.left < 8) fail(`mobile wheel inset ${JSON.stringify(layout.wheel)}`);
  if (layout.wheel && layout.gas && layout.wheel.right > layout.gas.left - 4) fail('wheel overlaps pedals');
  await page.screenshot({ path: `${SHOT}/qa-v3-stunt-mobile.png` });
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
