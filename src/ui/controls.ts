import type { LabState } from '../state/url';
import {
  ALL_INSTANCE_IDS,
  TRAY_GROUPS,
  buildWhisper,
  nextInGroup,
  nextOpenPart,
  partLabel,
  remainingInGroup,
} from '../engine/build-flow';
import { bindDriveConsole, driveConsoleMarkup, resetDriveConsole, syncDriveConsole } from './drive-console';

export type ChromeMode = 'build' | 'tune' | 'stunt' | 'lab';

export interface ControlHandlers {
  onParam: (key: string, value: number) => void;
  onResetBench: () => void;
  onResetTune: () => void;
  onStunt: () => void;
  onBuild: () => void;
  onTune: () => void;
  onLab: () => void;
  onInstant: () => void;
  onPickGroup: (groupId: string) => void;
  onDockPointerDown: (groupId: string, event: PointerEvent) => void;
  onRemove: () => void;
  onUndo: () => void;
  onSteer: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
  onThrottle: (value: number) => void;
  onPlace: () => void;
  onReframe: () => void;
  onReassemble: () => void;
  onRunAgain: () => void;
  onLabLever: (key: 'rpm' | 'wind' | 'ballast', value: number) => void;
  onLabRebuild: () => void;
}

const ICONS: Record<string, string> = {
  chassis: `<svg viewBox="0 0 52 42" aria-hidden="true"><path d="M8 16 L26 8 L44 16 L26 24 Z" fill="#E5CBA7" stroke="#6E4924" stroke-width="0.8"/><path d="M8 16 V22 L26 30 L44 22 V16" fill="#E5CBA7" stroke="#6E4924" stroke-width="0.8"/></svg>`,
  axle: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="8" y="19" width="36" height="4" rx="2" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/></svg>`,
  wheels: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="21" r="13" fill="#2C2E33"/><circle cx="26" cy="21" r="7" fill="#E5CBA7"/><circle cx="26" cy="21" r="3" fill="#D8A64A"/></svg>`,
  knuckles: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="18" cy="21" r="7" fill="#E5CBA7" stroke="#6E4924"/><path d="M25 21 H42" stroke="#D8A64A" stroke-width="3"/></svg>`,
  kingpins: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="23" y="8" width="6" height="26" rx="2" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/></svg>`,
  rack: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="8" y="18" width="36" height="7" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/><path d="M12 18 V14 H16 V18 M22 18 V14 H26 V18 M32 18 V14 H36 V18" fill="none" stroke="#6E4924"/></svg>`,
  links: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="12" cy="21" r="4" fill="none" stroke="#6E4924"/><circle cx="40" cy="21" r="4" fill="none" stroke="#6E4924"/><path d="M16 21 H36" stroke="#D8A64A" stroke-width="2.4"/></svg>`,
  steer: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="21" r="8" fill="#D8A64A" stroke="#6E4924"/></svg>`,
  caps: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="18" cy="21" r="7" fill="#D8A64A"/><circle cx="34" cy="21" r="7" fill="#D8A64A"/></svg>`,
  pins: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="16" y="8" width="4" height="26" rx="2" fill="#D8A64A"/><rect x="32" y="8" width="4" height="26" rx="2" fill="#D8A64A"/></svg>`,
  column: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="24" y="6" width="4" height="30" fill="#D8A64A"/></svg>`,
  body: `<svg viewBox="0 0 52 42" aria-hidden="true"><path d="M6 24 C10 12 20 10 28 12 C40 14 46 18 48 24 L44 28 H10 Z" fill="#E5CBA7" stroke="#6E4924"/></svg>`,
  wheel: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="21" r="12" fill="none" stroke="#D8A64A" stroke-width="2.4"/><circle cx="26" cy="21" r="3" fill="#D8A64A"/></svg>`,
  seat: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="14" y="20" width="24" height="8" rx="2" fill="#E5CBA7"/><rect x="14" y="10" width="6" height="12" fill="#E5CBA7"/></svg>`,
};

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <div class="edge-wash" aria-hidden="true"></div>
    <header class="top-bar">
      <div class="brand-lockup">
        <a class="brand-link" href="https://nightlab.dev">← Multi Potato Heads</a>
        <p class="brand-title"><em>No. 1</em>How to Build a Car</p>
      </div>
      <div class="mode-tabs" role="tablist" aria-label="Bench modes">
        <button type="button" id="mode-build" aria-pressed="true">Build</button>
        <button type="button" id="mode-tune" aria-pressed="false">Tune</button>
        <button type="button" id="mode-stunt" aria-pressed="false" disabled>Stunt</button>
        <button type="button" id="mode-lab" aria-pressed="false" disabled>Lab</button>
      </div>
      <div class="top-actions">
        <button type="button" class="quiet-btn btn-secondary reframe-link" id="reframe-cam" hidden>Reframe</button>
        <button type="button" class="quiet-btn btn-secondary" id="instant-build">Instant Build</button>
        <button type="button" class="quiet-btn btn-secondary" id="reset-bench">Reset</button>
      </div>
    </header>
    <aside class="tune-sheet" id="tune-sheet" hidden>
      <button type="button" class="sheet-close btn-secondary" id="tune-close">Close</button>
      <div class="tune-body">
        <p class="sheet-kicker">Tune</p>
        <h2>Set the rolling fit</h2>
        ${hairline('wheelbase', 'Wheelbase', 70, 120, 1, 90)}
        ${hairline('trackWidth', 'Track Width', 55, 90, 1, 68)}
        ${hairline('maxSteer', 'Steering Lock', 15, 40, 1, 30)}
        ${hairline('wheelRadius', 'Wheel Size', 12, 24, 0.5, 18)}
      </div>
      <footer class="tune-foot">
        <button type="button" class="btn-secondary" id="tune-reset">Reset defaults</button>
        <button type="button" class="btn-primary" id="tune-stunt">Test in Stunt →</button>
      </footer>
    </aside>
    <p class="banner" id="remix-banner" hidden>Remixing a shared build</p>
    <p class="banner notice" id="notice" hidden></p>
    <div class="spec-chip" id="spec-chip" hidden>
      <p id="spec-name"></p>
      <p id="spec-note"></p>
      <div class="spec-actions">
        <button type="button" class="btn-secondary" id="spec-remove">Remove</button>
        <button type="button" class="btn-secondary" id="spec-undo">Undo</button>
      </div>
    </div>
    <div class="build-whisper" id="build-whisper">
      <p id="build-step">1 / 20 · Chassis floor</p>
      <button type="button" class="place-cta btn-primary" id="place-part">Place Chassis floor</button>
    </div>
    <div class="parts-edge" id="parts-edge">
      <div class="parts-row" id="parts-dock"></div>
    </div>
    <div class="drive-hud" id="drive-hud" hidden>
      <p id="drive-status">Steering 0° · Speed 0.0 m/s</p>
      ${driveConsoleMarkup()}
    </div>
    <div class="stunt-bar" id="stunt-bar" hidden>
      <button type="button" class="btn-primary" id="reassemble">Reassemble & Retry</button>
      <button type="button" class="btn-secondary" id="stunt-tune">Tune Car</button>
      <p id="stunt-stats">Potatoes Bowled: 0 / 15 · Best Jump: 0.0m</p>
    </div>
    <div class="stunt-complete" id="stunt-complete" hidden>
      <p id="stunt-complete-copy">Desk Survived · 0/15 Potatoes Bowled</p>
      <button type="button" class="btn-primary" id="run-again">Run Again</button>
      <button type="button" class="btn-secondary" id="try-lab">Try Destruction Lab →</button>
    </div>
    <aside class="lab-panel" id="lab-panel" hidden>
      <p class="lab-kicker">CERTIFICATION BENCH · PUSH UNTIL FAILURE</p>
      ${hairline('rpm', 'Rollers', 0, 12000, 50, 0)}
      ${hairline('wind', 'Wind', 0, 1, 0.01, 0)}
      ${hairline('ballast', 'Ballast', 1, 30, 1, 1)}
    </aside>
    <aside class="lab-cert" id="lab-cert" hidden>
      <p class="cert-kicker">MULTI POTATO HEADS · DESTRUCTION CERTIFICATE</p>
      <div class="crash-row"><span>Peak speed</span><strong id="cert-rpm">0 RPM</strong></div>
      <div class="crash-row"><span>First part to fail</span><strong id="cert-part">—</strong></div>
      <div class="crash-row"><span>Potatoes ejected</span><strong id="cert-eject">0 / 1</strong></div>
      <p class="cert-verdict" id="cert-verdict">Chassis still inside birch tolerance.</p>
      <div class="crash-actions">
        <button type="button" class="btn-primary" id="lab-rebuild">Rebuild & Test Again</button>
        <button type="button" class="btn-secondary" id="lab-tune">Tune Car</button>
      </div>
    </aside>
    <p class="mount-hint" id="mount-hint" hidden></p>
  `;

  const dock = root.querySelector('#parts-dock');
  if (dock) {
    dock.innerHTML = TRAY_GROUPS.map(
      (group) => `
        <button type="button" class="part-slot" data-group="${group.id}" aria-pressed="false">
          ${ICONS[group.id] ?? ''}
          <span>${group.label}<i class="fit-mark" hidden> ✓</i></span>
        </button>`,
    ).join('');
  }

  root.querySelector('#mode-build')?.addEventListener('click', () => handlers.onBuild());
  root.querySelector('#mode-tune')?.addEventListener('click', () => handlers.onTune());
  root.querySelector('#mode-stunt')?.addEventListener('click', () => handlers.onStunt());
  root.querySelector('#mode-lab')?.addEventListener('click', () => handlers.onLab());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#instant-build')?.addEventListener('click', () => handlers.onInstant());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());
  root.querySelector('#place-part')?.addEventListener('click', () => handlers.onPlace());
  root.querySelector('#tune-close')?.addEventListener('click', () => handlers.onBuild());
  root.querySelector('#tune-stunt')?.addEventListener('click', () => handlers.onStunt());
  root.querySelector('#tune-reset')?.addEventListener('click', () => handlers.onResetTune());
  root.querySelector('#spec-remove')?.addEventListener('click', () => handlers.onRemove());
  root.querySelector('#spec-undo')?.addEventListener('click', () => handlers.onUndo());
  root.querySelector('#reassemble')?.addEventListener('click', () => handlers.onReassemble());
  root.querySelector('#stunt-tune')?.addEventListener('click', () => handlers.onTune());
  root.querySelector('#run-again')?.addEventListener('click', () => handlers.onRunAgain());
  root.querySelector('#try-lab')?.addEventListener('click', () => handlers.onLab());
  root.querySelector('#lab-rebuild')?.addEventListener('click', () => handlers.onLabRebuild());
  root.querySelector('#lab-tune')?.addEventListener('click', () => handlers.onTune());

  bindDockGestures(root, handlers);
  for (const input of root.querySelectorAll<HTMLInputElement>('#tune-sheet input')) {
    input.addEventListener('input', () => handlers.onParam(input.dataset.param ?? '', Number(input.value)));
  }
  for (const input of root.querySelectorAll<HTMLInputElement>('#lab-panel input')) {
    input.addEventListener('input', () => {
      const key = input.dataset.param;
      if (key === 'rpm' || key === 'wind' || key === 'ballast') handlers.onLabLever(key, Number(input.value));
    });
  }
  bindDriveConsole(root, handlers);
  guardTouchTree(root);
}

function bindDockGestures(root: HTMLElement, handlers: ControlHandlers): void {
  const dock = root.querySelector<HTMLElement>('#parts-dock');
  if (!dock) return;
  let gesture: {
    groupId: string;
    x: number;
    y: number;
    scrollLeft: number;
    pointerId: number;
    dragging: boolean;
    cancelled: boolean;
  } | null = null;
  let suppressClick = false;

  const stripScrolled = () => Boolean(gesture && Math.abs(dock.scrollLeft - gesture.scrollLeft) > 0.5);

  dock.addEventListener('scroll', () => {
    if (gesture) gesture.cancelled = true;
  });
  dock.addEventListener('pointerdown', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-group]');
    if (!btn?.dataset.group) return;
    gesture = {
      groupId: btn.dataset.group,
      x: event.clientX,
      y: event.clientY,
      scrollLeft: dock.scrollLeft,
      pointerId: event.pointerId,
      dragging: false,
      cancelled: false,
    };
  });
  window.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId || gesture.cancelled) return;
    if (stripScrolled()) {
      gesture.cancelled = true;
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const moved = Math.hypot(dx, dy);
    if (moved < 8) return;
    const canScroll = dock.scrollWidth > dock.clientWidth + 1;
    if (canScroll && Math.abs(dx) >= Math.abs(dy)) {
      gesture.cancelled = true;
      return;
    }
    if (!gesture.dragging) {
      gesture.dragging = true;
      handlers.onDockPointerDown(gesture.groupId, event);
    }
  });
  const finish = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const moved = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    const tapped = !gesture.cancelled && !gesture.dragging && moved < 8 && !stripScrolled();
    if (tapped) handlers.onPickGroup(gesture.groupId);
    suppressClick = true;
    gesture = null;
  };
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gesture = null;
    suppressClick = true;
  });
  dock.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-group]');
    if (btn?.dataset.group) handlers.onPickGroup(btn.dataset.group);
  });
}

function guardTouchTarget(el: Element | null, options: { preventHold?: boolean } = {}): void {
  if (!el) return;
  const prevent = (event: Event) => {
    event.preventDefault();
  };
  el.addEventListener('contextmenu', prevent);
  el.addEventListener('selectstart', prevent);
  if (options.preventHold) {
    el.addEventListener('touchstart', prevent, { passive: false });
    el.addEventListener('pointerdown', prevent);
  }
}

function guardTouchTree(root: HTMLElement): void {
  const nodes = root.querySelectorAll('button, a, input, .part-slot, .steer-wheel, .drive-pedal, .drive-console, .parts-row');
  for (const node of nodes) {
    const holdButton = node.id === 'steer-wheel' || node.id === 'drive-gas' || node.id === 'drive-brake';
    guardTouchTarget(node, { preventHold: holdButton });
  }
}

function hairline(key: string, label: string, min: number, max: number, step: number, value: number): string {
  return `
    <label class="hairline-slider">
      <span>${label}</span>
      <strong data-value-for="${key}">${value}</strong>
      <input type="range" data-param="${key}" min="${min}" max="${max}" step="${step}" value="${value}" />
    </label>
  `;
}

export function syncChrome(
  root: HTMLElement,
  state: LabState,
  mode: ChromeMode,
  inspected: { name: string; note: string } | null,
  drive: { steer: number; speed: number },
  ready: boolean,
  extras: {
    placeLabel?: string | null;
    cameraMoved?: boolean;
    placeable?: boolean;
    unlocked?: boolean;
    crashed?: boolean;
    completed?: boolean;
    bowled?: number;
    bestJump?: number;
    labCert?: {
      rpm: number;
      part: string;
      ejected: number;
      ballast: number;
      verdict: string;
    } | null;
    labLevers?: { rpm: number; wind: number; ballast: number };
  } = {},
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('.mode-tabs button')) {
    const id = button.id.replace('mode-', '');
    button.setAttribute('aria-pressed', String(id === mode));
    if (id === 'stunt' || id === 'lab') button.disabled = !extras.unlocked;
  }
  const parts = root.querySelector<HTMLElement>('#parts-edge');
  const whisper = root.querySelector<HTMLElement>('#build-whisper');
  const tune = root.querySelector<HTMLElement>('#tune-sheet');
  const hud = root.querySelector<HTMLElement>('#drive-hud');
  const stuntBar = root.querySelector<HTMLElement>('#stunt-bar');
  const complete = root.querySelector<HTMLElement>('#stunt-complete');
  const labPanel = root.querySelector<HTMLElement>('#lab-panel');
  const cert = root.querySelector<HTMLElement>('#lab-cert');
  if (parts) parts.hidden = mode !== 'build';
  if (whisper) whisper.hidden = mode !== 'build';
  if (tune) tune.hidden = mode !== 'tune';
  if (hud) hud.hidden = mode !== 'stunt' || Boolean(extras.crashed) || Boolean(extras.completed);
  if (stuntBar) stuntBar.hidden = !(mode === 'stunt' && extras.crashed);
  if (complete) complete.hidden = !(mode === 'stunt' && extras.completed);
  if (labPanel) labPanel.hidden = mode !== 'lab' || Boolean(extras.labCert);
  if (cert) cert.hidden = !(mode === 'lab' && extras.labCert);

  for (const group of TRAY_GROUPS) {
    const slot = root.querySelector<HTMLElement>(`[data-group="${group.id}"]`);
    if (!slot) continue;
    const remaining = remainingInGroup(group, state.a);
    slot.dataset.fitted = remaining.length ? 'false' : 'true';
    const label = slot.querySelector('span');
    if (label) label.innerHTML = `${group.label}${remaining.length === 0 ? '<i class="fit-mark"> ✓</i>' : ''}`;
  }

  for (const [key, value] of Object.entries(state.p)) {
    paintSlider(root, key, value);
  }
  if (extras.labLevers) {
    paintSlider(root, 'rpm', extras.labLevers.rpm);
    paintSlider(root, 'wind', extras.labLevers.wind);
    paintSlider(root, 'ballast', extras.labLevers.ballast);
    const windLabel = root.querySelector('[data-value-for="wind"]');
    if (windLabel) windLabel.textContent = extras.labLevers.wind < 0.34 ? 'Breeze' : extras.labLevers.wind > 0.8 ? 'Mach 0.3' : extras.labLevers.wind.toFixed(2);
    const rpmLabel = root.querySelector('[data-value-for="rpm"]');
    if (rpmLabel) rpmLabel.textContent = `${Math.round(extras.labLevers.rpm).toLocaleString('en-US')} RPM`;
  }

  const chip = root.querySelector<HTMLElement>('#spec-chip');
  if (chip) {
    chip.hidden = !inspected;
    const name = root.querySelector('#spec-name');
    const note = root.querySelector('#spec-note');
    if (name) name.textContent = inspected?.name ?? '';
    if (note) note.textContent = inspected?.note ?? '';
  }

  const step = root.querySelector('#build-step');
  if (step) step.textContent = buildWhisper(state.a);
  const placeBtn = root.querySelector<HTMLButtonElement>('#place-part');
  const next = nextOpenPart(state.a);
  if (placeBtn) {
    placeBtn.hidden = !next;
    placeBtn.textContent = next ? `Place ${partLabel(next)}` : 'Complete';
    placeBtn.disabled = Boolean(next && extras.placeable === false && extras.placeLabel);
  }

  const status = root.querySelector('#drive-status');
  if (status) status.textContent = `Steering ${drive.steer.toFixed(0)}° · Speed ${(Math.abs(drive.speed) / 32).toFixed(1)} m/s`;
  if (mode !== 'stunt' || !ready || extras.crashed || extras.completed) resetDriveConsole(root);
  else syncDriveConsole(root, drive, readDriveKeys());

  const stats = root.querySelector('#stunt-stats');
  if (stats) stats.textContent = `Potatoes Bowled: ${extras.bowled ?? 0} / 15 · Best Jump: ${(extras.bestJump ?? 0).toFixed(1)}m`;
  const done = root.querySelector('#stunt-complete-copy');
  if (done) done.textContent = `Desk Survived · ${extras.bowled ?? 0}/15 Potatoes Bowled`;

  if (extras.labCert) {
    const rpm = root.querySelector('#cert-rpm');
    const part = root.querySelector('#cert-part');
    const eject = root.querySelector('#cert-eject');
    const verdict = root.querySelector('#cert-verdict');
    if (rpm) rpm.textContent = `${extras.labCert.rpm.toLocaleString('en-US')} RPM`;
    if (part) part.textContent = extras.labCert.part;
    if (eject) eject.textContent = `${extras.labCert.ejected} / ${extras.labCert.ballast}`;
    if (verdict) verdict.textContent = extras.labCert.verdict;
  }

  const reframe = root.querySelector<HTMLElement>('#reframe-cam');
  const mobile = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  if (reframe) reframe.hidden = !(mobile && extras.cameraMoved && mode === 'build');
  void ALL_INSTANCE_IDS;
}

function paintSlider(root: HTMLElement, key: string, value: number): void {
  const input = root.querySelector<HTMLInputElement>(`input[data-param="${key}"]`);
  if (input && Number(input.value) !== value) input.value = String(value);
  if (input) {
    const min = Number(input.min);
    const max = Number(input.max);
    const pct = ((Number(input.value) - min) / Math.max(0.0001, max - min)) * 100;
    input.style.background = `linear-gradient(90deg, #2F6690 0%, #2F6690 ${pct}%, rgba(17,19,21,0.18) ${pct}%, rgba(17,19,21,0.18) 100%)`;
    input.style.backgroundSize = '100% 1px';
    input.style.backgroundRepeat = 'no-repeat';
    input.style.backgroundPosition = 'center';
  }
  const label = root.querySelector(`[data-value-for="${key}"]`);
  if (label && key !== 'rpm' && key !== 'wind') {
    label.textContent = key === 'wheelRadius' ? value.toFixed(1) : String(value);
  }
}

function readDriveKeys(): { gas: boolean; brake: boolean } {
  return {
    gas: keyIsDown('w') || keyIsDown('ArrowUp') || keyIsDown('arrowup'),
    brake: keyIsDown(' ') || keyIsDown('s') || keyIsDown('ArrowDown') || keyIsDown('arrowdown'),
  };
}

function keyIsDown(key: string): boolean {
  return heldUiKeys.has(key.toLowerCase()) || heldUiKeys.has(key);
}

const heldUiKeys = new Set<string>();
window.addEventListener('keydown', (event) => {
  heldUiKeys.add(event.key.toLowerCase());
});
window.addEventListener('keyup', (event) => {
  heldUiKeys.delete(event.key.toLowerCase());
});

export function groupPickId(groupId: string, installed: readonly string[]): string | null {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  if (!group) return null;
  return nextInGroup(group, installed);
}

export { partLabel };
