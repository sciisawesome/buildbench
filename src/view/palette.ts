/** Warm Harvest tokens. No red or vermilion hues. */
export const PALETTE = {
  washi: '#FBF7EE',
  washiCard: '#FBF7EE',
  toastedRusset: '#9C5B34',
  goldenStarch: '#D4A13E',
  butteryCream: '#F4ECDC',
  sumi: '#1F1B18',
  sumiMuted: '#5C5852',
  hairline: '#E4D7C4',
  charcoal: '#3A342C',
  warmMetal: '#8A6238',
  creamWheel: '#F4ECDC',
  russetDeep: '#9C5B34',
  walnut: '#9C5B34',
  birch: '#C4A574',
  track: '#5C5852',
} as const;

export type PaletteKey = keyof typeof PALETTE;

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace('#', '');
  const n = Number.parseInt(raw, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Hue in degrees, saturation 0–1, lightness 0–1. */
export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h, s, l };
}

/** Spec gate: hue 340–20° with saturation > 0.35 is a forbidden red/vermilion. */
export function isForbiddenRed(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const { h, s } = rgbToHsl(r, g, b);
  const inRedBand = h >= 340 || h <= 20;
  return inRedBand && s > 0.35;
}
