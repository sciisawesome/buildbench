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

async function assertTwoTabs(page, label) {
  const chrome = await page.evaluate(() => ({
    brand: document.querySelector('.brand-link')?.textContent ?? '',
    tabs: [...document.querySelectorAll('.mode-tabs button')].map((btn) => btn.textContent?.trim()),
    tune: Boolean(document.querySelector('#mode-tune, #tune-sheet, #stunt-tune, #lab-tune')),
    lab: Boolean(document.querySelector('#mode-lab, #lab-panel, #lab-cert, #try-lab')),
    leftover: [...document.querySelectorAll('button, a, p, h2, aside')].some((node) =>
      /^(Tune|Lab|Stunt)$/.test(node.textContent?.trim() ?? ''),
    ),
  }));
  if (chrome.brand !== '← Multi Potato Heads') fail(`${label} brand ${chrome.brand}`);
  if (chrome.tabs.join('|') !== 'Build|Drive') fail(`${label} tabs ${chrome.tabs}`);
  if (chrome.tune || chrome.lab || chrome.leftover) fail(`${label} leftover Tune/Lab/Stunt UI ${JSON.stringify(chrome)}`);
}

async function assertCaption(page, label) {
  const caption = await page.evaluate(() => ({
    text: document.querySelector('#build-caption')?.textContent?.trim() ?? '',
    debug: window.__BUILDBENCH_DEBUG__?.getCaption?.() ?? '',
    sentences: (document.querySelector('#build-caption')?.textContent?.match(/[.!?]/g) ?? []).length,
  }));
  if (!caption.text || caption.text !== caption.debug) fail(`${label} caption ${JSON.stringify(caption)}`);
  if (caption.sentences !== 1) fail(`${label} caption is not one sentence: ${caption.text}`);
}

async function canvasSignature(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!canvas || !gl) return null;
    const w = canvas.width;
    const h = canvas.height;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return Array.from(pixels);
  });
}

function pixelDelta(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) changed += 1;
  }
  return changed;
}

async function assertRackPinionMotion(page, label, shotPath) {
  await waitForAnim(page, 'rack-pinion', label);
  await page.waitForTimeout(280);
  const mid = await page.evaluate(() => {
    const motion = window.__KIT__.getMotion();
    return {
      rack: motion.readouts.rackShiftMm,
      pinion: motion.readouts.steerPinionDeg,
      rackZ: motion.transforms.rack?.position?.[2] ?? 0,
    };
  });
  if (Math.abs(mid.rack) < 0.15 || Math.abs(mid.pinion) < 1 || Math.abs(mid.rackZ) < 0.15) {
    fail(`${label} rack-pinion animation idle ${JSON.stringify(mid)}`);
  }
  const midPixels = await canvasSignature(page);
  if (shotPath) await page.screenshot({ path: shotPath });
  await page.waitForFunction(() => window.__BUILDBENCH_DEBUG__?.getAnimation?.().active === false, null, { timeout: 2500 });
  await page.waitForTimeout(80);
  const settledPixels = await canvasSignature(page);
  const changed = pixelDelta(midPixels, settledPixels);
  if (changed < 40) fail(`${label} rack-pinion animation changed only ${changed} pixels`);
}

async function waitForAnim(page, name, label) {
  const mid = await page.waitForFunction(
    (expected) => {
      const anim = window.__BUILDBENCH_DEBUG__?.getAnimation?.();
      if (!anim || anim.name !== expected || !anim.active) return null;
      if (anim.progress <= 0 || anim.progress >= 1) return null;
      return anim;
    },
    name,
    { timeout: 2500 },
  );
  const value = await mid.jsonValue();
  if (!value?.active) fail(`${label} ${name} animation not live ${JSON.stringify(value)}`);
}

async function placeUntil(page, count) {
  for (let i = 0; i < count; i += 1) {
    await page.click('#place-part');
    await page.waitForTimeout(35);
  }
}

async function assertHeaderRow(page, label) {
  const header = await page.evaluate(() => {
    const brand = document.querySelector('.brand-link')?.getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.top-actions button')]
      .filter((btn) => !btn.hidden && getComputedStyle(btn).display !== 'none')
      .map((btn) => {
        const box = btn.getBoundingClientRect();
        return { text: btn.textContent?.trim(), top: box.top, y: box.y, height: box.height, left: box.left, right: box.right };
      });
    return {
      brand,
      buttons,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      width: window.innerWidth,
    };
  });
  if (header.overflow) fail(`${label} header overflow`);
  if (!header.brand) fail(`${label} missing brand`);
  if (header.buttons.length < 2) fail(`${label} missing header actions`);
  const tops = header.buttons.map((btn) => btn.top);
  const ys = header.buttons.map((btn) => btn.y);
  if (Math.max(...tops) - Math.min(...tops) > 1.5) fail(`${label} header actions wrapped ${JSON.stringify(header.buttons)}`);
  if (Math.max(...ys) - Math.min(...ys) > 1.5) fail(`${label} header action y mismatch ${JSON.stringify(header.buttons)}`);
  if (Math.abs(header.brand.top - header.buttons[0].top) > 10) {
    fail(`${label} brand/actions not on one row ${header.brand.top} vs ${header.buttons[0].top}`);
  }
  for (const btn of header.buttons) {
    if (btn.height < 44) fail(`${label} tap target ${btn.text} ${btn.height}`);
    if (btn.left < 0 || btn.right > header.width + 1) fail(`${label} action overflow ${JSON.stringify(btn)}`);
  }
}

async function assertChaseFrame(page, label) {
  const frame = await page.evaluate(() => {
    const box = window.__KIT__.intactCarScreenBox();
    const marks = window.__KIT__.stuntLandmarkScreen();
    const cam = window.__KIT__.getCameraPosition();
    const pose = window.__KIT__.getPose();
    return { box, marks, cam, pose, w: window.innerWidth, h: window.innerHeight };
  });
  const pad = 4;
  if (frame.box.left < pad || frame.box.top < pad || frame.box.right > frame.w - pad || frame.box.bottom > frame.h - pad) {
    fail(`${label} drive car cropped ${JSON.stringify(frame.box)}`);
  }
  if (!(frame.cam.x < frame.pose.x - 40)) {
    fail(`${label} camera is not behind the roadster ${JSON.stringify({ cam: frame.cam, pose: frame.pose })}`);
  }
  for (const [name, point] of Object.entries(frame.marks)) {
    if (point.x < 0 || point.y < 0 || point.x > frame.w || point.y > frame.h) {
      fail(`${label} ${name} offscreen ${JSON.stringify(point)}`);
    }
  }
}

async function desktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = await collectErrors(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__ && window.__BUILDBENCH_DEBUG__);
  await page.evaluate(() => window.__KIT__.resetBench());
  await assertTwoTabs(page, 'desktop-build');
  await assertCaption(page, 'desktop-step-1');
  await assertCraft(page, 'desktop-build');

  await placeUntil(page, 3);
  await assertRackPinionMotion(page, 'desktop', `${SHOT}/qa-wrapup-p2-step3-rack-pinion-desktop.png`);
  await placeUntil(page, 8);
  await waitForAnim(page, 'steering-linkage', 'desktop');
  await page.screenshot({ path: `${SHOT}/qa-wrapup-build-anim-desktop.png` });
  await placeUntil(page, 4);
  await waitForAnim(page, 'steering-column', 'desktop');
  await placeUntil(page, 5);
  await waitForAnim(page, 'wheels', 'desktop');
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 20) fail(`desktop build ended at ${built}`);
  await page.waitForFunction(() => window.__KIT__.getMode() === 'drive', null, { timeout: 4000 });

  await page.evaluate(() => window.__KIT__.resetBench());
  await page.click('#instant-build');
  await page.waitForFunction(() => window.__KIT__.getMode() === 'drive', null, { timeout: 2500 });
  await assertTwoTabs(page, 'desktop-drive');
  await page.waitForTimeout(250);
  await assertChaseFrame(page, 'desktop');
  await page.screenshot({ path: `${SHOT}/qa-wrapup-drive-chase-desktop.png` });

  await page.evaluate(() => window.__KIT__.setDriveInput(1, 0));
  await page.waitForTimeout(2200);
  const throttleSpeed = await page.evaluate(() => Math.abs(window.__KIT__.getPose().speed) / 32);
  if (throttleSpeed < 2) fail(`desktop full-throttle speed ${throttleSpeed}`);
  const deadline = Date.now() + 20000;
  let bowled = 0;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => ({ x: window.__KIT__.getPose().x, bowled: window.__KIT__.getStunt().bowled }));
    bowled = state.bowled;
    if (state.x > 470 || bowled >= 8) break;
    await page.waitForTimeout(250);
  }
  if (bowled < 8) fail(`desktop straight run bowled ${bowled}`);
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(200);
  const crashStats = await page.evaluate(() => ({
    text: document.querySelector('#stunt-stats')?.textContent ?? '',
    bowled: window.__KIT__.getStunt().bowled,
    hidden: document.querySelector('#stunt-bar')?.hidden,
  }));
  if (crashStats.hidden) fail('crash sheet missing after bowling');
  if (crashStats.bowled < 8) fail(`crash sheet lost bowled count ${JSON.stringify(crashStats)}`);
  if (!crashStats.text.includes(`Potatoes Bowled: ${crashStats.bowled} / 15`)) {
    fail(`crash sheet readout ${crashStats.text}`);
  }
  await page.click('#reassemble');
  await page.waitForTimeout(120);

  await page.evaluate(() => {
    window.__KIT__.setDriveInput(1, 1);
  });
  const start = await page.evaluate(() => window.__KIT__.getPose());
  await page.waitForTimeout(2000);
  const turned = await page.evaluate(() => window.__KIT__.getPose());
  const yawDeg = Math.abs(turned.yaw - start.yaw) * (180 / Math.PI);
  if (turned.x - start.x < 30) fail(`desktop turn lacked forward progress ${turned.x - start.x}`);
  if (yawDeg < 8 || yawDeg > 120) fail(`desktop turn yaw ${yawDeg}`);
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));

  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(250);
  const crashUi = await page.evaluate(() => ({
    bar: !document.querySelector('#stunt-bar')?.hidden,
    tune: Boolean(document.querySelector('#stunt-tune')),
    scattered: window.__KIT__.scatteredCount(),
  }));
  if (!crashUi.bar) fail('yard-sale bar missing');
  if (crashUi.tune) fail('Tune Car still on crash bar');
  if (crashUi.scattered < 18) fail(`desktop crash scattered ${crashUi.scattered}`);
  await page.click('#reassemble');
  await page.waitForTimeout(150);
  const restored = await page.evaluate(() => window.__KIT__.crashLeftovers());
  if (restored !== 0) fail(`leaked meshes after reassemble: ${restored}`);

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
  await page.waitForFunction(() => window.__KIT__ && window.__BUILDBENCH_DEBUG__);
  await page.evaluate(() => window.__KIT__.resetBench());
  await assertTwoTabs(page, 'mobile-build');
  await assertCaption(page, 'mobile-step-1');
  await assertHeaderRow(page, 'mobile-390');
  await page.screenshot({ path: `${SHOT}/qa-wrapup-build-mobile.png` });
  await placeUntil(page, 3);
  await assertRackPinionMotion(page, 'mobile', null);
  const placeBtn = await page.evaluate(() => {
    const btn = document.querySelector('#place-part');
    const style = btn ? getComputedStyle(btn) : null;
    return {
      text: btn?.textContent?.trim() ?? '',
      height: btn?.getBoundingClientRect().height ?? 0,
      width: btn?.getBoundingClientRect().width ?? 0,
      wrap: style?.whiteSpace ?? '',
      lines: btn ? Math.round(btn.getBoundingClientRect().height / 18) : 0,
    };
  });
  if (placeBtn.text !== 'Place Brass end-caps') fail(`mobile place label ${placeBtn.text}`);
  if (placeBtn.wrap !== 'nowrap') fail(`mobile place wrap ${placeBtn.wrap}`);
  if (placeBtn.height > 56) fail(`mobile place button wrapped ${JSON.stringify(placeBtn)}`);
  await assertHeaderRow(page, 'mobile-step-4');
  await page.screenshot({ path: `${SHOT}/qa-wrapup-p2-build-mobile.png` });
  await page.evaluate(() => window.__KIT__.resetBench());

  await page.setViewportSize({ width: 360, height: 844 });
  await page.waitForTimeout(80);
  await assertHeaderRow(page, 'mobile-360');
  await page.setViewportSize({ width: 390, height: 844 });

  for (let i = 0; i < 20; i += 1) {
    const caption = await page.evaluate(() => document.querySelector('#build-caption')?.textContent?.trim() ?? '');
    if (!caption) fail(`mobile missing caption at step ${i + 1}`);
    await page.click('#place-part');
    await page.waitForTimeout(30);
  }
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 20) fail(`mobile build ended at ${built}`);
  await page.waitForFunction(() => window.__KIT__.getMode() === 'drive', null, { timeout: 4000 });
  await page.waitForTimeout(250);
  await assertHeaderRow(page, 'mobile-drive-header');
  const layout = await page.evaluate(() => {
    const wheel = document.querySelector('#steer-wheel')?.getBoundingClientRect();
    const gas = document.querySelector('#drive-gas')?.getBoundingClientRect();
    const brake = document.querySelector('#drive-brake')?.getBoundingClientRect();
    return { wheel, gas, brake, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  if (layout.overflow) fail('mobile overflow');
  if (!layout.wheel || layout.wheel.left < 8) fail(`mobile wheel inset ${JSON.stringify(layout.wheel)}`);
  if (layout.wheel && layout.gas && layout.wheel.right > layout.gas.left - 4) fail('wheel overlaps pedals');
  await assertChaseFrame(page, 'mobile');

  await page.evaluate(() => window.__KIT__.setDriveInput(1, 1));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOT}/qa-wrapup-drive-turn-mobile.png` });
  await page.waitForTimeout(800);
  const turn = await page.evaluate(() => window.__KIT__.getPose());
  const yawDeg = Math.abs(turn.yaw) * (180 / Math.PI);
  if (turn.x < 24) fail(`mobile turn lacked forward progress ${turn.x}`);
  if (yawDeg < 8 || yawDeg > 120) fail(`mobile turn yaw ${yawDeg}`);
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));

  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(250);
  const mobileCrash = await page.evaluate(() => {
    const bar = document.querySelector('#stunt-bar');
    const buttons = [...(bar?.querySelectorAll('button') ?? [])].map((btn) => {
      const box = btn.getBoundingClientRect();
      return { text: btn.textContent, overflow: btn.scrollWidth > btn.clientWidth + 1, width: box.width };
    });
    return { scattered: window.__KIT__.scatteredCount(), buttons, barHidden: bar?.hidden, tune: Boolean(document.querySelector('#stunt-tune')) };
  });
  if (mobileCrash.scattered < 18) fail(`mobile crash scattered ${mobileCrash.scattered}`);
  if (mobileCrash.tune) fail('mobile Tune Car still present');
  if (mobileCrash.buttons.some((btn) => btn.overflow)) fail(`mobile crash button overflow ${JSON.stringify(mobileCrash.buttons)}`);
  await page.click('#reassemble');
  await page.waitForTimeout(150);
  const restored = await page.evaluate(() => window.__KIT__.crashLeftovers());
  if (restored !== 0) fail(`mobile leaked meshes after reassemble: ${restored}`);
  await assertClean(page, errors, 'mobile');
  await page.close();
}

async function assertCraft(page, label) {
  const craft = await page.evaluate(async () => {
    await document.fonts.ready;
    const title = getComputedStyle(document.querySelector('.brand-title'));
    const tab = getComputedStyle(document.querySelector('.mode-tabs button'));
    const active = getComputedStyle(document.querySelector('.mode-tabs button[aria-pressed="true"]'));
    const buttons = [...document.querySelectorAll('button')].map((btn) => {
      const style = getComputedStyle(btn);
      return {
        text: btn.textContent?.trim() ?? '',
        deco: style.textDecorationLine,
        radius: style.borderRadius,
        height: btn.getBoundingClientRect().height,
        hidden: btn.hidden || btn.closest('[hidden]'),
      };
    });
    return {
      titleFont: title.fontFamily,
      titleWeight: title.fontWeight,
      titleTrack: title.letterSpacing,
      tabFont: tab.fontFamily,
      tabSize: tab.fontSize,
      tabWeight: tab.fontWeight,
      activeBar: `${active.borderBottomWidth} ${active.borderBottomColor}`,
      underlined: buttons.filter((btn) => btn.deco.includes('underline')),
      short: buttons.filter((btn) => !btn.hidden && btn.height > 0 && btn.height < 44 && !btn.text.match(/^(Build|Drive)$/)),
    };
  });
  if (!/Fraunces/i.test(craft.titleFont)) fail(`${label} title font ${craft.titleFont}`);
  if (craft.titleWeight !== '500') fail(`${label} title weight ${craft.titleWeight}`);
  if (!/Instrument Sans/i.test(craft.tabFont)) fail(`${label} tab font ${craft.tabFont}`);
  if (craft.tabSize !== '13px') fail(`${label} tab size ${craft.tabSize}`);
  if (craft.tabWeight !== '500') fail(`${label} tab weight ${craft.tabWeight}`);
  if (!craft.activeBar.startsWith('2px') || !craft.activeBar.includes('47, 102, 144')) {
    fail(`${label} active tab bar ${craft.activeBar}`);
  }
  if (craft.underlined.length) fail(`${label} underlined buttons ${JSON.stringify(craft.underlined)}`);
}

const browser = await launch();
try {
  await desktop(browser);
  await mobile(browser);
  console.log('qa-v3 passed');
} finally {
  await browser.close();
}
