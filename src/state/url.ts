import { CAR_BUILD_PARAMS, PREVIEW_PARAMS } from '../../registry/builds/car-01/build';
import { CAR_LESSON } from '../../registry/builds/car-01/lesson';
import type { ParamSpec } from '../framework/types';
import { clamp } from '../engine/math';
import {
  installedFromStep,
  stepFromInstalled,
  uniqueInstalled,
  type InstanceId,
} from '../engine/build-flow';

export const URL_VERSION = 1;
export const BUILD_ID = 'car-01';
export const SHARE_ORIGIN = 'https://buildbench.nightlab.dev/';

export interface LabState {
  v: 1;
  build: 'car-01';
  step: number;
  p: {
    wheelbase: number;
    trackWidth: number;
    wheelRadius: number;
    axleClearance: number;
    maxSteer: number;
    ackermann: number;
    pushImpulse: number;
  };
  s: {
    steerInput: number;
    rollScrub: number;
  };
  a: InstanceId[];
}

export interface LoadResult {
  state: LabState;
  notice: string | null;
  shared: boolean;
}

const DESIGN_SPECS = CAR_BUILD_PARAMS;
const PREVIEW_SPECS = PREVIEW_PARAMS;

export function defaultState(): LabState {
  return {
    v: 1,
    build: 'car-01',
    step: 1,
    p: {
      wheelbase: 90,
      trackWidth: 68,
      wheelRadius: 18,
      axleClearance: 0.3,
      maxSteer: 30,
      ackermann: 1,
      pushImpulse: 1,
    },
    s: {
      steerInput: 0,
      rollScrub: 0,
    },
    a: [],
  };
}

function specByKey(key: string): ParamSpec | undefined {
  return [...DESIGN_SPECS, ...PREVIEW_SPECS].find((spec) => spec.key === key);
}

export function clampToSpec(key: string, value: number): number {
  const spec = specByKey(key);
  if (!spec || !Number.isFinite(value)) return spec?.default ?? 0;
  const stepped = Math.round(value / spec.step) * spec.step;
  const clamped = clamp(stepped, spec.min, spec.max);
  const decimals = spec.step < 1 ? 2 : 0;
  return Number(clamped.toFixed(decimals));
}

export function clampState(raw: LabState): LabState {
  const next = defaultState();
  next.a = uniqueInstalled(raw.a ?? []);
  next.step = next.a.length ? stepFromInstalled(next.a) : clamp(Math.round(raw.step || 1), 1, CAR_LESSON.length);
  if (!next.a.length && next.step > 1) next.a = installedFromStep(next.step);
  if (next.a.length) next.step = stepFromInstalled(next.a);
  next.p.wheelbase = clampToSpec('wheelbase', raw.p.wheelbase);
  next.p.trackWidth = clampToSpec('trackWidth', raw.p.trackWidth);
  next.p.wheelRadius = clampToSpec('wheelRadius', raw.p.wheelRadius);
  next.p.axleClearance = clampToSpec('axleClearance', raw.p.axleClearance);
  next.p.maxSteer = clampToSpec('maxSteer', raw.p.maxSteer);
  next.p.ackermann = clampToSpec('ackermann', raw.p.ackermann);
  next.p.pushImpulse = clampToSpec('pushImpulse', raw.p.pushImpulse ?? 1);
  next.s.steerInput = clampToSpec('steerInput', raw.s.steerInput);
  next.s.steerInput = clamp(next.s.steerInput, -next.p.maxSteer, next.p.maxSteer);
  next.s.rollScrub = clampToSpec('rollScrub', raw.s.rollScrub);
  return next;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const byte of bytes) bin += String.fromCharCode(byte);
  const b64 = btoa(bin);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeState(state: LabState): string {
  const payload = clampState(state);
  const json = JSON.stringify(payload);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

export function decodeState(encoded: string): LabState {
  const json = new TextDecoder().decode(base64UrlToBytes(encoded));
  const parsed = JSON.parse(json) as Partial<LabState> & { a?: unknown };
  if (parsed.v !== 1 || parsed.build !== 'car-01' || !parsed.p || !parsed.s) {
    throw new Error('Unsupported build payload');
  }
  const step = typeof parsed.step === 'number' ? parsed.step : 1;
  const installed = Array.isArray(parsed.a)
    ? uniqueInstalled(parsed.a.map(String))
    : installedFromStep(step);
  return clampState({
    v: 1,
    build: 'car-01',
    step,
    p: {
      wheelbase: Number(parsed.p.wheelbase),
      trackWidth: Number(parsed.p.trackWidth),
      wheelRadius: Number(parsed.p.wheelRadius),
      axleClearance: Number(parsed.p.axleClearance),
      maxSteer: Number(parsed.p.maxSteer),
      ackermann: Number(parsed.p.ackermann),
      pushImpulse: Number(parsed.p.pushImpulse ?? 1),
    },
    s: {
      steerInput: Number(parsed.s.steerInput),
      rollScrub: Number(parsed.s.rollScrub),
    },
    a: installed,
  });
}

export function hashFromState(state: LabState): string {
  return `#v=1&b=${encodeState(state)}`;
}

export function shareUrl(state: LabState, origin = SHARE_ORIGIN): string {
  const base = origin.endsWith('/') ? origin : `${origin}/`;
  return `${base}${hashFromState(state)}`;
}

export function loadFromHash(hash: string): LoadResult {
  const fallback = defaultState();
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed) return { state: fallback, notice: null, shared: false };
  const params = new URLSearchParams(trimmed);
  const version = params.get('v');
  const blob = params.get('b');
  if (!blob) {
    return { state: fallback, notice: 'That link was incomplete, so the lab opened the default car.', shared: false };
  }
  if (version && version !== '1') {
    return { state: fallback, notice: 'That shared build used an older layout, so the lab opened the default car.', shared: false };
  }
  try {
    const state = decodeState(blob);
    return { state, notice: null, shared: true };
  } catch {
    return { state: fallback, notice: 'That shared build could not be read, so the lab opened the default car.', shared: false };
  }
}

export function statesEqual(a: LabState, b: LabState): boolean {
  return encodeState(a) === encodeState(b);
}

export function designParams(state: LabState): Record<string, number> {
  return { ...state.p };
}
