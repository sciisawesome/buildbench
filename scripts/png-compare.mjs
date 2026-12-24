import { readFileSync } from 'node:fs';

/** Decode two PNGs in Chromium and return mean and max per-channel deltas. */
export async function comparePng(page, leftPath, rightPath) {
  const left = readFileSync(leftPath).toString('base64');
  const right = readFileSync(rightPath).toString('base64');
  return page.evaluate(async ({ left, right }) => {
    async function pixels(b64) {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return { width: img.width, height: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
    }
    const a = await pixels(left);
    const b = await pixels(right);
    if (a.width !== b.width || a.height !== b.height) {
      return { ok: false, reason: `size ${a.width}x${a.height} vs ${b.width}x${b.height}` };
    }
    let sum = 0;
    let max = 0;
    const n = a.data.length;
    for (let i = 0; i < n; i += 1) {
      const d = Math.abs(a.data[i] - b.data[i]);
      sum += d;
      if (d > max) max = d;
    }
    const mean = sum / n;
    return { ok: mean <= 1.25 && max <= 18, mean, max, width: a.width, height: a.height };
  }, { left, right });
}
