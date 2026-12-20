/** Cutting-mat stage and Warm Harvest paper chrome. No red or vermilion hues. */
export const PALETTE = {
  matBase: '#3F5B4F',
  matEdge: '#334B41',
  shadow: '#1B2621',
  paper: '#FCFBF7',
  paperWarm: '#F6F3EC',
  ink: '#171717',
  inkMuted: '#5C5852',
  hairline: '#DFD7C8',
  birch: '#E6D3B3',
  aluminum: '#D0CCC4',
  russet: '#C27D42',
  russetDeep: '#B0723C',
  tire: '#2C2B29',
  hub: '#DFD9CE',
  brass: '#E4B248',
  keyLight: '#FFF9F0',
  rimLight: '#EDE9DF',
  gridMinor: 'rgba(246, 243, 236, 0.07)',
  gridMajor: 'rgba(246, 243, 236, 0.14)',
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
