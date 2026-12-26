#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const HEX = /#([0-9a-fA-F]{6})\b/g;

const REQUIRED = ['F7F8FA', 'FFFFFF', 'EEF1F4', '111315', '4E555E', '666D75', '2F6690'];

const ALLOWED = new Set([
  'FFFFFF',
  'F7F8FA',
  'EEF1F4',
  '111315',
  '4E555E',
  '666D75',
  '2F6690',
  'E4B248',
  '6E4924',
  'D8A64A',
  'E5CBA7',
  '8A6542',
  'B88746',
  'DEC098',
  '9C6234',
  '8C8274',
  'D6D9DE',
  '8A9098',
  'C49A6C',
  'EDE0B8',
  '2C2E33',
  '000000',
  '4A4E54',
  'D5D8DC',
  'F4F5F7',
  'E9E7E2',
  'DDE2DC',
  'B5C2B7',
  'DFC8A6',
  '3B424A',
  'B8BEC6',
  '7BB3D9',
  'F3D37A',
  'EDCB94',
  'EAB04A',
  'F7B93E',
  '33343A',
  'F6EEDF',
  '9A6238',
  '3E8C93',
  '2A626B',
  'F6F0EA',
  '3A2F28',
  'DAD2C8',
  'BFB0A0',
  'FFF4E6',
  'CFC4B8',
  'D9DDE2',
]);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, acc);
    else acc.push(path);
  }
  return acc;
}

function hsl(hex) {
  const n = Number.parseInt(hex, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

const files = [
  ...walk(join(ROOT, 'src')),
  ...walk(join(ROOT, 'registry')),
  join(ROOT, 'index.html'),
  ...(statSync(DIST, { throwIfNoEntry: false }) ? walk(DIST) : []),
];

const errors = [];
const seen = new Set();
for (const file of files) {
  if (!/\.(css|ts|html|js|mjs)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  if (/Tokyo Craft Studio/i.test(text)) errors.push(`${file}: forbidden studio name`);
  for (const match of text.matchAll(HEX)) {
    const hex = match[1];
    if (!hex) continue;
    const upper = hex.toUpperCase();
    seen.add(upper);
    const { h, s } = hsl(hex);
    if ((h >= 340 || h <= 20) && s > 0.35) {
      errors.push(`${file}: forbidden red/vermilion #${hex} (h=${h.toFixed(1)}, s=${s.toFixed(2)})`);
    }
    if (ALLOWED.size && !ALLOWED.has(upper) && !file.includes('/dist/')) {
      errors.push(`${file}: color #${hex} is outside the locked tokens`);
    }
  }
}

for (const token of REQUIRED) {
  if (!seen.has(token) && !files.some((file) => {
    if (!/\.(css|ts|html)$/.test(file) || file.includes('/dist/')) return false;
    return readFileSync(file, 'utf8').toUpperCase().includes(`#${token}`);
  })) {
    errors.push(`missing Pure Daylight White token #${token}`);
  }
}

const paletteSrc = readFileSync(join(ROOT, 'src/view/palette.ts'), 'utf8');
if (!paletteSrc.includes('#F7F8FA') || !paletteSrc.includes('#FFFFFF') || !paletteSrc.includes('#EEF1F4')) {
  errors.push('palette.ts must lock Pure Daylight White table tokens');
}
if (/#EFE6DA|#E6DACB|#F5EDE4|#FCF8F2|#FFF4E2/i.test(paletteSrc)) {
  errors.push('palette.ts still contains sepia/plaster table tokens');
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('palette check passed');
