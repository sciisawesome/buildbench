import { CAR_BUILD_PARAMS } from '../../registry/builds/car-01/build';
import type { ParamSpec } from '../framework/types';
import type { LabState } from '../state/url';
import { manualMarkup } from './manual';

export interface ControlHandlers {
  onParam: (key: string, value: number) => void;
  onAutoAssemble: () => void;
  onResetBench: () => void;
  onDrive: () => void;
  onBench: () => void;
  onCopy: () => void;
  onManual: (open: boolean) => void;
  onTune: (open: boolean) => void;
  onThrottle: (value: number) => void;
  onSteer: (value: number) => void;
}

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <div class="chrome">
      <button type="button" id="manual-open">Build Manual</button>
      <button type="button" id="tune-open">Tune</button>
      <button type="button" id="mode-drive">Drive</button>
      <button type="button" id="mode-bench" hidden>Bench</button>
      <button type="button" id="auto-assemble">Auto-assemble</button>
      <button type="button" id="reset-bench">Reset bench</button>
      <button type="button" id="copy-link">Copy link</button>
    </div>
    ${manualMarkup()}
    <div class="tune-sheet" id="tune-sheet" hidden>
      <header class="manual-head">
        <h2>Tune</h2>
        <button type="button" id="tune-close">Close</button>
      </header>
      <div id="design-sliders"></div>
      <dl class="readouts" id="readouts"></dl>
    </div>
    <p class="drive-keys" id="drive-keys" hidden>
      <kbd>W</kbd><span>push</span>
      <kbd>A</kbd><kbd>D</kbd><span>steer</span>
      <kbd>S</kbd><span>reverse</span>
    </p>
    <p class="run-note" id="run-note" hidden></p>
    <div class="drive-hud" id="drive-hud" hidden>
      <div class="steer-pad">
        <button type="button" id="steer-left">Left</button>
        <button type="button" id="steer-right">Right</button>
      </div>
      <div class="throttle-pad">
        <button type="button" id="throttle-rev">Reverse</button>
        <button type="button" id="throttle-fwd">Push</button>
      </div>
    </div>
    <p class="part-readout" id="part-readout" hidden></p>
    <p class="copy-status" id="copy-status" hidden></p>
    <p class="mount-hint" id="mount-hint" hidden></p>
  `;

  const design = root.querySelector('#design-sliders');
  if (design) design.append(...CAR_BUILD_PARAMS.map((spec) => sliderEl(spec, handlers)));

  root.querySelector('#manual-open')?.addEventListener('click', () => handlers.onManual(true));
  root.querySelector('#manual-close')?.addEventListener('click', () => handlers.onManual(false));
  root.querySelector('#tune-open')?.addEventListener('click', () => handlers.onTune(true));
  root.querySelector('#tune-close')?.addEventListener('click', () => handlers.onTune(false));
  root.querySelector('#auto-assemble')?.addEventListener('click', () => handlers.onAutoAssemble());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#copy-link')?.addEventListener('click', () => handlers.onCopy());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#mode-bench')?.addEventListener('click', () => handlers.onBench());

  hold(root, '#steer-left', () => handlers.onSteer(-1), () => handlers.onSteer(0));
  hold(root, '#steer-right', () => handlers.onSteer(1), () => handlers.onSteer(0));
  hold(root, '#throttle-fwd', () => handlers.onThrottle(1), () => handlers.onThrottle(0));
  hold(root, '#throttle-rev', () => handlers.onThrottle(-1), () => handlers.onThrottle(0));
}

function hold(root: HTMLElement, selector: string, start: () => void, end: () => void): void {
  const btn = root.querySelector(selector);
  if (!btn) return;
  btn.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    start();
  });
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointerleave', end);
  btn.addEventListener('pointercancel', end);
}

function sliderEl(spec: ParamSpec, handlers: ControlHandlers): HTMLElement {
  const wrap = document.createElement('label');
  wrap.className = 'slider';
  wrap.innerHTML = `
    <span>${spec.label} <strong data-value-for="${spec.key}">${spec.default}</strong> <em>${spec.unit === 'deg' ? 'deg' : spec.unit === 'ratio' ? 'ratio' : 'mm'}</em></span>
    <input type="range" data-param="${spec.key}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${spec.default}" />
    ${spec.learn ? `<small>${spec.learn}</small>` : ''}
  `;
  wrap.querySelector('input')?.addEventListener('input', (event) => {
    handlers.onParam(spec.key, Number((event.target as HTMLInputElement).value));
  });
  return wrap;
}

export function syncChrome(
  root: HTMLElement,
  state: LabState,
  mode: 'bench' | 'drive',
  note: string,
  manualOpen: boolean,
  tuneOpen: boolean,
  readout = '',
): void {
  for (const [key, value] of Object.entries(state.p)) {
    const input = root.querySelector<HTMLInputElement>(`input[data-param="${key}"]`);
    if (input && Number(input.value) !== value) input.value = String(value);
    const label = root.querySelector(`[data-value-for="${key}"]`);
    if (label) label.textContent = key === 'axleClearance' || key === 'ackermann' || key === 'wheelRadius'
      ? value.toFixed(2).replace(/\.00$/, '')
      : String(value);
  }
  const drive = root.querySelector<HTMLButtonElement>('#mode-drive');
  const bench = root.querySelector<HTMLButtonElement>('#mode-bench');
  const hud = root.querySelector<HTMLElement>('#drive-hud');
  const keys = root.querySelector<HTMLElement>('#drive-keys');
  if (drive) drive.hidden = mode === 'drive';
  if (bench) bench.hidden = mode !== 'drive';
  if (hud) hud.hidden = mode !== 'drive';
  if (keys) keys.hidden = mode !== 'drive';
  const noteEl = root.querySelector<HTMLElement>('#run-note');
  if (noteEl) {
    noteEl.textContent = note;
    noteEl.hidden = mode !== 'drive' || !meaningfulNote(note);
  }
  const manual = root.querySelector<HTMLElement>('#manual-sheet');
  const tune = root.querySelector<HTMLElement>('#tune-sheet');
  if (manual) manual.hidden = !manualOpen;
  if (tune) tune.hidden = !tuneOpen;
  const partEl = root.querySelector<HTMLElement>('#part-readout');
  if (partEl) {
    partEl.textContent = readout;
    partEl.hidden = !readout;
  }
}

function meaningfulNote(note: string): boolean {
  return !/rolling cleanly|tracking cleanly|Pick a part/i.test(note);
}
