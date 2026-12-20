/** Sunlit craft-table tokens. No red or vermilion hues. */
export const PALETTE = {
  tableLight: '#F5EDE4',
  tableMid: '#EFE6DA',
  tableShade: '#E6DACB',
  paperTop: '#FCF8F2',
  paperBot: '#F7EFE4',
  ink: '#1C1A17',
  inkBody: '#544D44',
  inkSoft: '#70675B',
  inkFaint: '#8C8274',
  russet: '#9C6234',
  brass: '#E4B248',
  brassDeep: '#6E4924',
  brassSatin: '#D8A64A',
  birch: '#E5CBA7',
  shadow: '#8C7258',
  keyLight: '#FFF4E2',
  skyFill: '#FDF7EE',
  groundFill: '#D8C7B2',
  tire: '#E5CBA7',
  hub: '#D8A64A',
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
