/** Pure Daylight White tokens. No red or vermilion hues. */
export const PALETTE = {
  // Shared with the potato entrance: white page, one ink, matte clay colors taken from the crew.
  page: '#FFFFFF',
  clayFrame: '#EDCB94',
  clayBody: '#EAB04A',
  clayTire: '#33343A',
  clayDisc: '#F6EEDF',
  clayWood: '#9A6238',
  clayTeal: '#3E8C93',
  clayTealDeep: '#2A626B',
  clayCream: '#F6F0EA',
  clayShadow: '#3A2F28',
  road: '#DAD2C8',
  roadMark: '#BFB0A0',
  roadEdge: '#F6EEDF',
  tableLight: '#FFFFFF',
  tableMid: '#F7F8FA',
  tableShade: '#EEF1F4',
  paperTop: '#FFFFFF',
  paperBot: '#FFFFFF',
  ink: '#111315',
  inkBody: '#4E555E',
  inkSoft: '#666D75',
  inkFaint: '#666D75',
  accent: '#2F6690',
  russet: '#9C6234',
  brass: '#E4B248',
  brassDeep: '#6E4924',
  brassSatin: '#D8A64A',
  birch: '#E5CBA7',
  shadow: '#8A9098',
  keyLight: '#FFFFFF',
  skyFill: '#FFFFFF',
  groundFill: '#EEF1F4',
  tire: '#2C2E33',
  hub: '#D8A64A',
  rubber: '#2C2E33',
  concrete: '#D6D9DE',
  mortar: '#8A9098',
  potato: '#C49A6C',
  starch: '#EDE0B8',
  clipboard: '#EDE0B8',
  asphalt: '#4A4E54',
  curb: '#D5D8DC',
  lane: '#F4F5F7',
  linen: '#E9E7E2',
  berm: '#DDE2DC',
  sage: '#B5C2B7',
  crown: '#DFC8A6',
  slate: '#3B424A',
  aluminum: '#B8BEC6',
  sparkBlue: '#7BB3D9',
  sparkGold: '#F3D37A',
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
