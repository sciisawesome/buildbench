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

// The finished car drives off by itself about 3 seconds after the last tap, however slow the computer is.
// So the page itself looks half a second after that tap, then holds the drive-off while the finished car is checked.
// If a very slow computer has already driven off by then, the app's own clock must show the car got its full 3 seconds.
async function watchFinish(page) {
  await page.evaluate(() => {
    const before = window.__KIT__.getHandover().started;
    const look = () => {
      const { started } = window.__KIT__.getHandover();
      if (started === before && window.__KIT__.getMode() === 'build') return;
      document.removeEventListener('click', look);
      setTimeout(() => {
        const { skipped, liveMs } = window.__KIT__.getHandover();
        window.__finish = { mode: window.__KIT__.getMode(), skipped, liveMs };
        window.__KIT__.holdHandover(true);
      }, 500);
    };
    document.addEventListener('click', look);
  });
}

async function overlapReport(page) {
  return page.evaluate(() => {
    const place = document.querySelector('#place-part')?.getBoundingClientRect();
    const nodes = [...document.querySelectorAll('#build-step, #build-caption, #step-card, #spec-chip, #spec-name, #spec-note, #build-line, .banner, #stunt-bar, #stunt-stats, #stunt-complete')].filter((el) => {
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

/** One tap per step: the right card, and a wrong one that the car must shake off. */
const BUILD_TAPS = [
  ['frame', 'potato'],
  ['springs', 'wheels'],
  ['axles', 'broom'],
  ['motor', 'wheels'],
  ['battery', 'steering'],
  ['rod', 'broom'],
  ['steering', 'potato'],
  ['brakes', 'body'],
  ['body', 'wheels'],
  ['wheels', 'potato'],
];
/** Steps whose mechanism moves as soon as it is on: springs, steering, brakes. */
const MOVING_STEPS = [1, 6, 7];

/** Three big cards, all on screen at once, so nobody has to swipe. */
async function assertCards(page, label, right) {
  const cards = await page.evaluate(() => [...document.querySelectorAll('#parts-dock .part-slot')].map((el) => {
    const box = el.getBoundingClientRect();
    return { id: el.dataset.card, left: box.left, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
  }));
  const view = page.viewportSize();
  if (cards.length !== 3 || new Set(cards.map((card) => card.id)).size !== 3) fail(`${label} cards ${JSON.stringify(cards)}`);
  if (!cards.some((card) => card.id === right)) fail(`${label} is missing ${right}`);
  for (const card of cards) {
    if (card.width < 88 || card.height < 88) fail(`${label} small card ${JSON.stringify(card)}`);
    if (card.left < 0 || card.right > view.width || card.bottom > view.height) fail(`${label} card off screen ${JSON.stringify(card)}`);
  }
}

const installedCount = (page) => page.evaluate(() => window.__KIT__.getState().a.length);

/** Moves a finger from the middle of a card by each step, then lets go. */
async function touchCard(page, id, steps) {
  const at = await page.evaluate((card) => {
    const box = document.querySelector(`[data-card="${card}"]`).getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, id);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [at]);
  for (const [dx, dy] of steps) await send('touchMove', [{ x: at.x + dx, y: at.y + dy }]);
  await send('touchEnd', []);
  await page.waitForTimeout(60);
}

/** Fingers slide. A loose tap and a drag onto the car both pick the part, and a sideways swipe points to it. */
async function assertFingers(page) {
  const line = () => page.evaluate(() => document.querySelector('#build-line')?.textContent ?? '');
  if ((await line()) !== 'Tap the missing part') fail(`mobile first line ${await line()}`);
  await touchCard(page, 'frame', [[9, 2], [18, 4]]);
  let count = await installedCount(page);
  if (count === 0) fail('mobile loose tap did nothing');
  if ((await line()) !== 'Tap the missing part') fail(`mobile second line ${await line()}`);
  await touchCard(page, 'battery', [[-40, 0], [-120, 4]]);
  if ((await installedCount(page)) !== count) fail('mobile sideways swipe placed a part');
  const hopping = await page.evaluate(() => document.querySelector('.is-hopping')?.dataset.card ?? '');
  if (hopping !== 'springs') fail(`mobile sideways swipe pointed to ${hopping || 'nothing'}`);
  await touchCard(page, 'springs', [[0, -60], [-20, -200]]);
  if ((await installedCount(page)) <= count) fail('mobile drag onto the car did nothing');
  await page.evaluate(() => window.__KIT__.resetBench());
}

async function assertBouncesOff(page, label, wrong) {
  const before = await installedCount(page);
  await page.click(`[data-card="${wrong}"]`);
  await page.waitForTimeout(120);
  if ((await installedCount(page)) !== before) fail(`${label} let ${wrong} onto the car`);
  const said = await page.evaluate(() => document.querySelector('#build-says')?.textContent ?? '');
  if (!/won't stay on there/.test(said)) fail(`${label} said ${said}`);
}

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
      if (!el || el.closest('[hidden]')) return null;
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    return {
      wheel: box('#steer-wheel'),
      count: box('#egg-count'),
      header: box('.top-bar'),
      pedals: Boolean(document.querySelector('#drive-gas, #drive-brake')),
      countText: document.querySelector('#egg-count')?.textContent ?? '',
      width: window.innerWidth,
      height: window.innerHeight,
      world: window.__KIT__.roadSummary(),
    };
  });
  if (!/^\d+ of 50 eggs$/.test(hud.countText)) fail(`${label} egg count ${hud.countText}`);
  if (!hud.world.finish || hud.world.boosts !== 0) fail(`${label} markers ${JSON.stringify(hud.world)}`);
  if (hud.pedals) fail(`${label} pedals still present`);
  if (!hud.wheel || !hud.count) fail(`${label} controls ${JSON.stringify(hud)}`);
  // A turned wheel's box is larger than the wheel, so allow for its corners.
  if (hud.wheel.left < 0 || hud.wheel.right > hud.width || hud.wheel.bottom > hud.height + 24) fail(`${label} wheel off screen ${JSON.stringify(hud.wheel)}`);
  if (boxesOverlap(hud.wheel, hud.count)) fail(`${label} wheel overlaps egg count`);
  if (boxesOverlap(hud.count, hud.header)) fail(`${label} egg count overlaps header`);
}

/** The car goes by itself, meets eggs, cracks the giant one and offers another go. */
async function assertRunEnds(page, label) {
  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.waitForFunction(() => window.__KIT__.getRun().eggs > 0, null, { timeout: 30000 });
  const before = await page.evaluate(() => window.__KIT__.getRun().clock);
  if (!(before > 0)) fail(`${label} clock stands at ${before}`);
  await page.evaluate(() => {
    window.__KIT__.giveEggs(49);
    window.__KIT__.jump(330);
  });
  await page.waitForFunction(() => window.__KIT__.getRun().giantS !== null, null, { timeout: 30000 });
  await page.evaluate(() => window.__KIT__.jump(window.__KIT__.getRun().giantS - 420));
  await page.waitForFunction(() => window.__KIT__.getRun().bump !== null, null, { timeout: 30000 });
  await page.waitForSelector('#run-again', { state: 'visible', timeout: 30000 });
  const end = await page.evaluate(() => ({
    text: document.querySelector('#finale')?.textContent ?? '',
    wheel: document.querySelector('#steer-wheel')?.closest('[hidden]') !== null,
    fall: window.__KIT__.getFall(),
  }));
  if (!/Not an egg\.\s+50 eggs in \d+\.\ds, your best yet!/.test(end.text) || !end.wheel || end.fall) fail(`${label} ending ${JSON.stringify(end)}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/qa-v41-ending-${label}.png` });
  await page.click('#run-again');
  await page.waitForFunction(() => window.__KIT__.getFall() === null && window.__KIT__.getRun().bump === null, null, { timeout: 30000 });
  const again = await page.evaluate(() => ({ run: window.__KIT__.getRun(), pose: window.__KIT__.getPose(), hidden: document.querySelector('#finale')?.hidden }));
  if (again.run.eggs > 1 || again.run.giantS !== null || !(again.run.best > 0) || Math.hypot(again.pose.x, again.pose.z) > 400 || !again.hidden) fail(`${label} drive again ${JSON.stringify(again)}`);
}

/** A finger that is down always steers: pressed and held still, slid, beside a second finger, and through a restart. */
async function assertThumbSteers(page) {
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
  const turns = async (side, what) => {
    const turned = await page
      .waitForFunction((want) => window.__KIT__.getSteerAngle() * want > 1.5, side, { timeout: 5000 })
      .then(() => true, () => false);
    if (!turned) fail(`${what} did not steer: ${await page.evaluate(() => window.__KIT__.getSteerAngle())}`);
  };
  const restart = () => page.evaluate(() => window.__KIT__.enterDrive());
  const wheel = await page.evaluate(() => {
    const box = document.querySelector('#wheel-place').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  const sway = (shift) => page.evaluate((px) => {
    const { style } = document.querySelector('#steer-wheel');
    style.animation = px === null ? '' : 'none';
    style.transform = px === null ? '' : `translateX(${px}px)`;
  }, shift);
  // The wheel sways while the words are up. Wherever it is, the side of its place that is pressed is the side it steers to.
  for (const shift of [-26, 26]) {
    for (const side of [-1, 1]) {
      await restart();
      await sway(shift);
      await touch('touchStart', [1, wheel.x + side * 18, wheel.y]);
      await turns(side, `side ${side} with the wheel swayed ${shift}px`);
      await touch('touchEnd');
    }
  }
  await sway(null);
  for (const side of [-1, 1]) {
    await restart();
    await touch('touchStart', [1, wheel.x + side * 36, wheel.y]);
    await turns(side, `holding side ${side} of the wheel`);
    await restart();
    await turns(side, `the same finger ${side} after a restart`);
    await touch('touchEnd');
    await restart();
    await touch('touchStart', [1, 195, 420]);
    await touch('touchMove', [1, 195 + side * 80, 424]);
    await turns(side, `sliding ${side}`);
    await restart();
    await touch('touchStart', [1, 195 + side * 80, 424], [2, 195 - side * 90, 500]);
    await touch('touchEnd', [2, 195 - side * 90, 500]);
    await page.waitForTimeout(150);
    await restart();
    await turns(side, `the finger left on side ${side}`);
    await touch('touchEnd');
  }
  await restart();
}

async function headerRow(page) {
  return page.evaluate(() => {
    const link = document.querySelector('.brand-link')?.getBoundingClientRect();
    const tabs = document.querySelector('.mode-tabs')?.getBoundingClientRect();
    const actions = document.querySelector('.top-actions')?.getBoundingClientRect();
    const title = document.querySelector('.brand-title');
    const titleBox = title ? title.getBoundingClientRect() : null;
    return { link, tabs, actions, title: title?.textContent, titleTop: titleBox?.top, titleHeight: titleBox?.height };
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
  if (chrome.brand !== 'Notanegg') fail(`brand ${chrome.brand}`);
  if (chrome.tabs.join('|') !== 'Build|Drive') fail(`tabs ${chrome.tabs}`);
  if (BUILD_TAPS.length > 12) fail(`build takes ${BUILD_TAPS.length} taps`);
  for (let i = 0; i < BUILD_TAPS.length; i += 1) {
    if (i === BUILD_TAPS.length - 1) await watchFinish(page);
    const [right, wrong] = BUILD_TAPS[i];
    const label = `desktop step ${i + 1}`;
    await assertStepClear(page, label);
    await assertCards(page, label, right);
    await assertBouncesOff(page, label, wrong);
    const count = await installedCount(page);
    const before = await page.evaluate(() => window.__KIT__.mechanismSample());
    await page.click(`[data-card="${right}"]`);
    if ((await installedCount(page)) <= count) fail(`${label} did not take ${right}`);
    if (MOVING_STEPS.includes(i)) {
      // The parts swing back and forth, so look at the whole swing and not at one moment of it.
      let moved = 0;
      let after = before;
      for (let look = 0; look < 6; look += 1) {
        await page.waitForTimeout(70);
        after = await page.evaluate(() => window.__KIT__.mechanismSample());
        moved = Math.max(moved, Math.abs(after.coil - before.coil) + Math.abs(after.motor - before.motor) + Math.abs(after.rackZ - before.rackZ) + Math.abs(after.knuckle - before.knuckle) + Math.abs(after.caliper - before.caliper) + Math.abs(after.shaft - before.shaft));
      }
      if (moved < 0.02) {
        const anim = await page.evaluate(() => window.__KIT__.getAnimation());
        fail(`${label} did not move ${JSON.stringify({ before, after, anim })}`);
      }
    }
    if (i === 7) {
      await page.evaluate(() => window.__KIT__.inspectPart('steer-wheel'));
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
      await page.evaluate(() => window.__KIT__.inspectPart('steer-wheel'));
    }
  }
  const built = await page.evaluate(() => window.__KIT__.getState().a.length);
  if (built !== 40) fail(`desktop build ended at ${built}`);
  const finish = await (await page.waitForFunction(() => window.__finish)).jsonValue();
  const fit = await page.evaluate(() => window.__KIT__.fitAudit());
  console.log(`half a second after the last tap: ${JSON.stringify(finish)}`);
  if (finish.mode !== 'build' && (finish.skipped || finish.liveMs < 2900)) fail(`complete shot left build: ${JSON.stringify(finish)}`);
  if (!fit || fit.potato) fail(`desktop potato or missing fit ${JSON.stringify(fit)}`);
  const seated = await page.evaluate(() => window.__KIT__.getState().a.includes('seat'));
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
  await page.evaluate(() => window.__KIT__.giveEggs(20));
  await page.evaluate(() => window.__KIT__.setDriveInput(1, 1));
  await page.waitForFunction(() => window.__KIT__.getFall()?.phase === 'falling', null, { timeout: 20000 });
  await page.evaluate(() => window.__KIT__.setDriveInput(0, 0));
  await page.waitForFunction(() => window.__KIT__.getFall()?.phase === 'rebuilding', null, { timeout: 20000 });
  await page.waitForFunction(() => window.__KIT__.getFall() === null, null, { timeout: 20000 });
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => ({ pose: window.__KIT__.getPose(), contact: window.__KIT__.roadContact(), eggs: window.__KIT__.getRun().eggs, clock: window.__KIT__.getRun().clock }));
  if (back.eggs !== 0 || !(back.clock > 2.5)) fail(`desktop after a fall: ${back.eggs} eggs, clock ${back.clock}`);
  if (Math.hypot(back.pose.x, back.pose.z) > 5) fail(`desktop restart at ${back.pose.x}, ${back.pose.z}`);
  if (back.contact.length !== 4 || back.contact.some((wheel) => Math.abs(wheel.wheelBottomY - wheel.roadTopY) >= 0.1)) fail(`desktop rebuilt car ${JSON.stringify(back.contact)}`);
  await assertRunEnds(page, 'desktop');
  await assertClean(page, errors, 'desktop');
  await page.close();
}

/** Someone who has built the car before comes back and goes straight to the drive. */
async function assertInstantBuild(page) {
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__KIT__);
  await page.waitForSelector('#instant-build', { state: 'visible', timeout: 5000 });
  if ((await page.evaluate(() => window.__KIT__.getState().a.length)) !== 0) fail('a new visit does not start at the first part');
  await page.screenshot({ path: `${SHOT}/qa-v41-instant-build-mobile.png` });
  await page.tap('#instant-build');
  await page.waitForFunction(() => window.__KIT__.getMode() === 'drive', null, { timeout: 20000 });
  if ((await page.evaluate(() => window.__KIT__.getState().a.length)) !== 40) fail('instant build left parts out');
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
  if (await page.isVisible('#instant-build')) fail('instant build shows before the first build');
  await assertFingers(page);
  for (let i = 0; i < BUILD_TAPS.length; i += 1) {
    const [right, wrong] = BUILD_TAPS[i];
    const label = `mobile step ${i + 1}`;
    await assertStepClear(page, label);
    await assertCards(page, label, right);
    if (i === BUILD_TAPS.length - 1) await assertBouncesOff(page, label, wrong);
    else await page.tap(`[data-card="${right}"]`);
  }
  const row = await headerRow(page);
  if (row.title !== 'How to Build a Car' || row.titleTop < row.tabs.bottom - 2 || row.titleHeight > 34) fail(`mobile title ${JSON.stringify(row)}`);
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
  await page.screenshot({ path: `${SHOT}/qa-v41-build-last-step-mobile.png` });
  await page.evaluate(() => window.__KIT__.autoAssemble());
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__KIT__.enterDrive());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/qa-v41-p2-drive-mobile.png` });
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail('mobile drive overflow');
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
  await assertThumbSteers(page);
  await assertRunEnds(page, 'mobile');
  await assertInstantBuild(page);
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
