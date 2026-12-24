import { readFileSync } from 'node:fs';

/** Decode two PNGs in Chromium and return mean and max per-channel deltas. */
export async function comparePng(page, leftPath, rightPath, crop = null) {
  const left = readFileSync(leftPath).toString('base64');
  const right = readFileSync(rightPath).toString('base64');
  return page.evaluate(async ({ left, right, crop }) => {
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
    const x0 = crop?.x ?? 0;
    const y0 = crop?.y ?? 0;
    const x1 = crop ? Math.min(a.width, crop.x + crop.w) : a.width;
    const y1 = crop ? Math.min(a.height, crop.y + crop.h) : a.height;
    let sum = 0;
    let max = 0;
    let n = 0;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = (y * a.width + x) * 4;
        for (let c = 0; c < 3; c += 1) {
          const d = Math.abs(a.data[i + c] - b.data[i + c]);
          sum += d;
          n += 1;
          if (d > max) max = d;
        }
      }
    }
    const mean = n ? sum / n : 0;
    return { ok: mean <= 1.25 && max <= 18, mean, max, width: a.width, height: a.height, crop };
  }, { left, right, crop });
}
