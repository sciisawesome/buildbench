#!/usr/bin/env node
/**
 * Fail when the finished car-01 model no longer matches the committed
 * share-card source render or the composed Open Graph image.
 *
 *   QA_URL=http://127.0.0.1:4173/ node scripts/check-finished-car.mjs
 */
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { comparePng } from './png-compare.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CAR = join(ROOT, 'public/finished-car.png');
const OG = join(ROOT, 'public/og-buildbench-car.png');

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

function run(script, env) {
  const result = spawnSync(process.execPath, [join(ROOT, 'scripts', script)], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`${script} failed`);
  }
}

if (!existsSync(CAR) || !existsSync(OG)) {
  throw new Error('missing public/finished-car.png or public/og-buildbench-car.png');
}

const tmp = mkdtempSync(join(tmpdir(), 'finished-car-'));
const rendered = join(tmp, 'finished-car.png');
const composed = join(tmp, 'og-buildbench-car.png');

run('render-finished-car.mjs', { OUT: rendered });
run('compose-og.mjs', { CAR: rendered, OUT: composed });

const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  const car = await comparePng(page, rendered, CAR);
  const og = await comparePng(page, composed, OG, { x: 620, y: 140, w: 560, h: 390 });
  await page.close();
  if (!car.ok) {
    throw new Error(`finished car render drifted from public/finished-car.png: ${JSON.stringify(car)}`);
  }
  if (!og.ok) {
    throw new Error(`share card car drifted from the finished car render: ${JSON.stringify(og)}`);
  }
  console.log(`finished car images match the current model (car mean ${car.mean.toFixed(3)}, og mean ${og.mean.toFixed(3)})`);
} finally {
  await browser.close();
}
