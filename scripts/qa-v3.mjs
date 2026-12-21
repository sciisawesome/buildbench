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
  await assertCraft(page, 'desktop-build');
  await page.screenshot({ path: `${SHOT}/qa-v3-p3-build-desktop.png` });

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
  await assertStuntSpawn(page, 'desktop');
  await page.screenshot({ path: `${SHOT}/qa-v3-p2-stunt-spawn-desktop.png` });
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
  await page.screenshot({ path: `${SHOT}/qa-v3-stunt-desktop.png` });

  const wheel = await page.locator('#steer-wheel').boundingBox();
  const gas = await page.locator('#drive-gas').boundingBox();
  if (!wheel || !gas) fail('missing stunt controls');
  await page.mouse.move(wheel.x + wheel.width / 2, wheel.y + wheel.height / 2);
  await page.mouse.down();
  await page.mouse.move(wheel.x + wheel.width / 2 + 38, wheel.y + wheel.height / 2);
  await page.mouse.up();

  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(250);
  const crashUi = await page.evaluate(() => ({
    bar: !document.querySelector('#stunt-bar')?.hidden,
    scattered: window.__KIT__.scatteredCount(),
  }));
  if (!crashUi.bar) fail('yard-sale bar missing');
  if (crashUi.scattered < 18) fail(`desktop crash scattered ${crashUi.scattered}`);
  await page.click('#reassemble');
  await page.waitForTimeout(150);
  const restored = await page.evaluate(() => window.__KIT__.crashLeftovers());
  if (restored !== 0) fail(`leaked meshes after reassemble: ${restored}`);

  await page.click('#mode-lab');
  await page.waitForTimeout(250);
  await assertLabPanelClear(page, 'desktop');
  await page.screenshot({ path: `${SHOT}/qa-v3-lab-desktop.png` });
  await page.evaluate(() => window.__KIT__.setLabLevers({ rpm: 11800, wind: 0.95, ballast: 24 }));
  await page.waitForTimeout(700);
  const labScatter = await page.evaluate(() => window.__KIT__.scatteredCount());
  if (labScatter < 18) fail(`desktop lab scattered ${labScatter}`);
  await page.waitForTimeout(700);
  const cert = await page.evaluate(() => ({
    hidden: document.querySelector('#lab-cert')?.hidden,
    header: document.querySelector('.cert-kicker')?.textContent ?? '',
    part: document.querySelector('#cert-part')?.textContent ?? '',
  }));
  if (cert.hidden) fail('destruction certificate missing');
  if (!cert.header.includes('MULTI POTATO HEADS · DESTRUCTION CERTIFICATE')) fail(`cert header ${cert.header}`);
  await page.screenshot({ path: `${SHOT}/qa-v3-lab-cert.png` });
  await page.screenshot({ path: `${SHOT}/qa-v3-p2-lab-cert-desktop.png` });
  await assertCertificate(page, 'desktop');
  await page.screenshot({ path: `${SHOT}/qa-v3-p3-lab-cert-desktop.png` });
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
  await assertStuntSpawn(page, 'mobile');
  await page.screenshot({ path: `${SHOT}/qa-v3-stunt-mobile.png` });
  await page.screenshot({ path: `${SHOT}/qa-v3-p2-stunt-spawn-mobile.png` });
  await page.evaluate(() => window.__KIT__.yardSale());
  await page.waitForTimeout(250);
  const mobileCrash = await page.evaluate(() => {
    const bar = document.querySelector('#stunt-bar');
    const buttons = [...(bar?.querySelectorAll('button') ?? [])].map((btn) => {
      const box = btn.getBoundingClientRect();
      return { text: btn.textContent, overflow: btn.scrollWidth > btn.clientWidth + 1, width: box.width };
    });
    return { scattered: window.__KIT__.scatteredCount(), buttons, barHidden: bar?.hidden };
  });
  if (mobileCrash.scattered < 18) fail(`mobile crash scattered ${mobileCrash.scattered}`);
  if (mobileCrash.buttons.some((btn) => btn.overflow)) fail(`mobile crash button overflow ${JSON.stringify(mobileCrash.buttons)}`);
  await assertCraft(page, 'mobile-crash');
  await page.screenshot({ path: `${SHOT}/qa-v3-p2-stunt-crash-mobile.png` });
  await page.screenshot({ path: `${SHOT}/qa-v3-p3-stunt-crash-mobile.png` });
  await page.click('#reassemble');
  await page.click('#mode-lab');
  await page.waitForTimeout(250);
  await assertLabPanelClear(page, 'mobile');
  await assertClean(page, errors, 'mobile');
  await page.close();
}

async function assertStuntSpawn(page, label) {
  const frame = await page.evaluate(() => {
    const box = window.__KIT__.intactCarScreenBox();
    const marks = window.__KIT__.stuntLandmarkScreen();
    return { box, marks, w: window.innerWidth, h: window.innerHeight };
  });
  const pad = 4;
  if (frame.box.left < pad || frame.box.top < pad || frame.box.right > frame.w - pad || frame.box.bottom > frame.h - pad) {
    fail(`${label} stunt car cropped ${JSON.stringify(frame.box)}`);
  }
  for (const [name, point] of Object.entries(frame.marks)) {
    if (point.x < 0 || point.y < 0 || point.x > frame.w || point.y > frame.h) {
      fail(`${label} ${name} offscreen ${JSON.stringify(point)}`);
    }
  }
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
      short: buttons.filter((btn) => !btn.hidden && btn.height > 0 && btn.height < 44 && !btn.text.match(/^(Build|Tune|Stunt|Lab)$/)),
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

async function assertCertificate(page, label) {
  const cert = await page.evaluate(() => {
    const card = document.querySelector('#lab-cert');
    const kicker = document.querySelector('.cert-kicker');
    const metric = document.querySelector('#cert-rpm');
    const rebuild = document.querySelector('#lab-rebuild');
    const tune = document.querySelector('#lab-tune');
    if (!card || !kicker || !metric || !rebuild || !tune) return { missing: true };
    const cardStyle = getComputedStyle(card);
    const kickerStyle = getComputedStyle(kicker);
    const metricStyle = getComputedStyle(metric);
    const row = document.querySelector('.lab-cert .crash-row');
    const box = card.getBoundingClientRect();
    const clipped = [...card.querySelectorAll('p, span, strong, button')].some((node) => node.scrollWidth > node.clientWidth + 1);
    return {
      missing: false,
      hidden: card.hidden,
      bg: cardStyle.backgroundColor,
      opacity: cardStyle.opacity,
      topBar: `${cardStyle.borderTopWidth} ${cardStyle.borderTopColor}`,
      kickerFont: kickerStyle.fontFamily,
      kickerColor: kickerStyle.color,
      kickerTransform: kickerStyle.textTransform,
      metricFont: metricStyle.fontFamily,
      metricNums: metricStyle.fontVariantNumeric,
      divider: row ? getComputedStyle(row).borderTopStyle : '',
      rebuildBg: getComputedStyle(rebuild).backgroundColor,
      rebuildRadius: getComputedStyle(rebuild).borderRadius,
      tuneBg: getComputedStyle(tune).backgroundColor,
      box,
      clipped,
      viewport: { w: window.innerWidth, h: window.innerHeight },
    };
  });
  if (cert.missing || cert.hidden) fail(`${label} certificate missing`);
  if (cert.bg !== 'rgb(255, 255, 255)' || cert.opacity !== '1') fail(`${label} cert not opaque ${cert.bg} ${cert.opacity}`);
  if (!cert.topBar.startsWith('2px') || !cert.topBar.includes('17, 19, 21')) fail(`${label} cert top bar ${cert.topBar}`);
  if (!/JetBrains Mono/i.test(cert.kickerFont)) fail(`${label} cert header font ${cert.kickerFont}`);
  if (cert.kickerColor !== 'rgb(47, 102, 144)' || cert.kickerTransform !== 'uppercase') {
    fail(`${label} cert header style ${cert.kickerColor} ${cert.kickerTransform}`);
  }
  if (!/JetBrains Mono/i.test(cert.metricFont) || !String(cert.metricNums).includes('tabular-nums')) {
    fail(`${label} cert metric ${cert.metricFont} ${cert.metricNums}`);
  }
  if (cert.divider !== 'dashed') fail(`${label} cert divider ${cert.divider}`);
  if (cert.rebuildBg !== 'rgb(17, 19, 21)' || cert.rebuildRadius !== '6px') {
    fail(`${label} rebuild button ${cert.rebuildBg} ${cert.rebuildRadius}`);
  }
  if (cert.tuneBg !== 'rgb(255, 255, 255)') fail(`${label} tune button ${cert.tuneBg}`);
  if (cert.box.left < 0 || cert.box.right > cert.viewport.w + 1 || cert.box.bottom > cert.viewport.h + 1) {
    fail(`${label} cert clipped ${JSON.stringify(cert.box)}`);
  }
  if (cert.clipped) fail(`${label} cert text clipped`);
}

async function assertLabPanelClear(page, label) {
  const overlap = await page.evaluate(() => {
    const panel = document.querySelector('#lab-panel')?.getBoundingClientRect();
    const car = window.__KIT__.intactCarScreenBox();
    if (!panel) return { missing: true };
    const hit = !(car.right < panel.left || car.left > panel.right || car.bottom < panel.top || car.top > panel.bottom);
    return { hit, panel, car };
  });
  if (overlap.missing) fail(`${label} lab panel missing`);
  if (overlap.hit) fail(`${label} lab panel overlaps car ${JSON.stringify(overlap)}`);
}

const browser = await launch();
try {
  await desktop(browser);
  await mobile(browser);
  console.log('qa-v3 passed');
} finally {
  await browser.close();
}
