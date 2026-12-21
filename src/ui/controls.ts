import type { LabState } from '../state/url';
import { TRAY_GROUPS, nextInGroup, partLabel, remainingInGroup } from '../engine/build-flow';
import { bindDriveConsole, driveConsoleMarkup, resetDriveConsole, syncDriveConsole } from './drive-console';
import { manualMarkup, renderManualStep } from './manual';

export type ChromeMode = 'bench' | 'tune' | 'drive';

export interface ControlHandlers {
  onParam: (key: string, value: number) => void;
  onResetBench: () => void;
  onResetTune: () => void;
  onDrive: () => void;
  onBench: () => void;
  onTune: () => void;
  onManual: (open: boolean) => void;
  onManualStep: (delta: number) => void;
  onPickGroup: (groupId: string) => void;
  onDockPointerDown: (groupId: string, event: PointerEvent) => void;
  onRemove: () => void;
  onUndo: () => void;
  onReadyDrive: () => void;
  onSteer: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
  onThrottle: (value: number) => void;
  onPlace: () => void;
  onReframe: () => void;
  onCourse: (on: boolean) => void;
  onSafetyTest: () => void;
  onCrashAgain: () => void;
  onCrashBack: () => void;
}

const ICONS: Record<string, string> = {
  chassis: `<svg viewBox="0 0 52 42" aria-hidden="true"><path d="M8 16 L26 8 L44 16 L26 24 Z" fill="#E5CBA7" stroke="#6E4924" stroke-width="0.8"/><path d="M8 16 V22 L26 30 L44 22 V16" fill="#E5CBA7" stroke="#6E4924" stroke-width="0.8"/></svg>`,
  axle: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="8" y="19" width="36" height="4" rx="2" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/></svg>`,
  wheels: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="21" r="13" fill="#E5CBA7" stroke="#6E4924" stroke-width="0.8"/><circle cx="26" cy="21" r="4" fill="#D8A64A"/></svg>`,
  knuckles: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="18" cy="21" r="7" fill="#E5CBA7" stroke="#6E4924"/><path d="M25 21 H42" stroke="#D8A64A" stroke-width="3"/></svg>`,
  kingpins: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="23" y="8" width="6" height="26" rx="2" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/></svg>`,
  rack: `<svg viewBox="0 0 52 42" aria-hidden="true"><rect x="8" y="18" width="36" height="7" fill="#D8A64A" stroke="#6E4924" stroke-width="0.7"/><path d="M12 18 V14 H16 V18 M22 18 V14 H26 V18 M32 18 V14 H36 V18" fill="none" stroke="#6E4924"/></svg>`,
  links: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="12" cy="21" r="4" fill="none" stroke="#6E4924"/><circle cx="40" cy="21" r="4" fill="none" stroke="#6E4924"/><path d="M16 21 H36" stroke="#D8A64A" stroke-width="2.4"/></svg>`,
  steer: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="14" r="7" fill="#D8A64A" stroke="#6E4924"/><rect x="24" y="20" width="4" height="14" fill="#D8A64A"/></svg>`,
  caps: `<svg viewBox="0 0 52 42" aria-hidden="true"><circle cx="26" cy="21" r="8" fill="#E4B248" stroke="#6E4924"/><circle cx="26" cy="21" r="3" fill="#FFFFFF"/></svg>`,
};

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <div class="edge-wash" aria-hidden="true"></div>
    <header class="top-bar">
      <div class="brand-lockup">
        <a class="brand-link" href="https://nightlab.dev">← Multi Potato Studio</a>
        <p class="brand-title"><em>No. 1</em>How to Build a Car</p>
      </div>
      <div class="mode-tabs" role="tablist" aria-label="Bench modes">
        <button type="button" id="mode-bench" aria-pressed="true">Bench</button>
        <button type="button" id="mode-tune" aria-pressed="false">Tune</button>
        <button type="button" id="mode-drive" aria-pressed="false">Drive</button>
      </div>
      <div class="top-actions">
        <button type="button" class="quiet-btn reframe-link" id="reframe-cam" hidden>Reframe</button>
        <button type="button" class="quiet-btn drive-only" id="course-toggle" hidden aria-pressed="true">Course</button>
        <button type="button" class="quiet-btn drive-only" id="safety-test" hidden>Safety Test</button>
        <button type="button" class="quiet-btn" id="reset-bench">Reset</button>
        <button type="button" class="manual-toggle" id="manual-toggle" aria-pressed="false">Manual</button>
      </div>
    </header>
    ${manualMarkup()}
    <aside class="tune-sheet" id="tune-sheet" hidden>
      <button type="button" class="sheet-close" id="tune-close">Close</button>
      <div class="tune-body">
        <p class="sheet-kicker">Studio Tune</p>
        <h2>Set the rolling fit</h2>
        ${hairline('wheelbase', 'Wheelbase', 70, 120, 1, 90)}
        ${hairline('trackWidth', 'Track', 55, 90, 1, 68)}
        ${hairline('wheelRadius', 'Wheel radius', 12, 24, 0.5, 18)}
        ${hairline('maxSteer', 'Steering lock', 15, 40, 1, 30)}
        ${hairline('axleClearance', 'Bearing clearance', 0.2, 0.4, 0.05, 0.3)}
        ${hairline('pushImpulse', 'Push impulse', 0.4, 1.6, 0.05, 1)}
      </div>
      <footer class="tune-foot">
        <button type="button" id="tune-reset">Reset defaults</button>
        <button type="button" id="tune-drive">Test in Drive →</button>
      </footer>
    </aside>
    <p class="banner" id="remix-banner" hidden>Remixing a shared build</p>
    <p class="banner notice" id="notice" hidden></p>
    <div class="spec-chip" id="spec-chip" hidden>
      <p id="spec-name"></p>
      <p id="spec-note"></p>
      <div class="spec-actions">
        <button type="button" id="spec-remove">Remove</button>
        <button type="button" id="spec-undo">Undo</button>
      </div>
    </div>
    <p class="place-fallback" id="place-fallback" hidden>
      Tap the outline · or <button type="button" class="place-link" id="place-part">Place Chassis →</button>
    </p>
    <div class="parts-edge" id="parts-edge">
      <div class="parts-row" id="parts-dock"></div>
      <div class="edge-aside">
        <p class="orbit-hint">Drag to orbit · Scroll to zoom</p>
        <button type="button" class="ready-cta" id="ready-drive" hidden>Ready to drive <span>→</span></button>
      </div>
    </div>
    <div class="drive-hud" id="drive-hud" hidden>
      <p id="drive-status">Steering 0° · Speed 0.0 m/s</p>
      ${driveConsoleMarkup()}
      <p class="drive-hints">Drag wheel &amp; press pedals — or use W A S D · Space to brake</p>
    </div>
    <p class="mount-hint" id="mount-hint" hidden></p>
    <p class="copy-status" id="copy-status" hidden></p>
    <aside class="crash-report" id="crash-report" hidden>
      <p class="crash-kicker">EURO NCAP · MULTI POTATO SAFETY PROTOCOL</p>
      <h2>Tuber Survival Report</h2>
      <div class="crash-row"><span>Chassis integrity</span><strong>100% (birch intact)</strong></div>
      <div class="crash-row"><span>Passenger integrity</span><strong id="crash-passenger">14% (mashed)</strong></div>
      <div class="crash-row"><span>Recommended next step</span><strong>Add butter and salt</strong></div>
      <p class="crash-rating">★★★★★ Chassis · ★☆☆☆☆ Potato</p>
      <div class="crash-actions">
        <button type="button" id="crash-again">Run again</button>
        <button type="button" id="crash-back">Back to Drive</button>
      </div>
    </aside>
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

  root.querySelector('#mode-bench')?.addEventListener('click', () => handlers.onBench());
  root.querySelector('#mode-tune')?.addEventListener('click', () => handlers.onTune());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());
  root.querySelector('#course-toggle')?.addEventListener('click', () => {
    const btn = root.querySelector<HTMLButtonElement>('#course-toggle');
    handlers.onCourse(btn?.getAttribute('aria-pressed') !== 'true');
  });
  root.querySelector('#safety-test')?.addEventListener('click', () => handlers.onSafetyTest());
  root.querySelector('#crash-again')?.addEventListener('click', () => handlers.onCrashAgain());
  root.querySelector('#crash-back')?.addEventListener('click', () => handlers.onCrashBack());
  root.querySelector('#place-part')?.addEventListener('click', () => handlers.onPlace());
  root.querySelector('#manual-toggle')?.addEventListener('click', () => {
    const sheet = root.querySelector<HTMLElement>('#manual-sheet');
    handlers.onManual(Boolean(sheet?.hidden));
  });
  root.querySelector('#manual-close')?.addEventListener('click', () => handlers.onManual(false));
  root.querySelector('#tune-close')?.addEventListener('click', () => handlers.onBench());
  root.querySelector('#manual-prev')?.addEventListener('click', () => handlers.onManualStep(-1));
  root.querySelector('#manual-next')?.addEventListener('click', () => {
    const next = root.querySelector<HTMLButtonElement>('#manual-next');
    if (next?.dataset.action === 'drive') handlers.onReadyDrive();
    else handlers.onManualStep(1);
  });
  root.querySelector('#ready-drive')?.addEventListener('click', () => handlers.onReadyDrive());
  root.querySelector('#tune-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#tune-reset')?.addEventListener('click', () => handlers.onResetTune());
  root.querySelector('#spec-remove')?.addEventListener('click', () => handlers.onRemove());
  root.querySelector('#spec-undo')?.addEventListener('click', () => handlers.onUndo());

  bindDockGestures(root, handlers);
  root.querySelector('#manual-parts')?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-dock]');
    if (btn?.dataset.dock) handlers.onPickGroup(btn.dataset.dock);
  });

  for (const input of root.querySelectorAll<HTMLInputElement>('#tune-sheet input')) {
    input.addEventListener('input', () => handlers.onParam(input.dataset.param ?? '', Number(input.value)));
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
  manualOpen: boolean,
  manualStep: number,
  inspected: { name: string; note: string } | null,
  drive: { steer: number; speed: number },
  ready: boolean,
  extras: {
    placeLabel?: string | null;
    cameraMoved?: boolean;
    placeable?: boolean;
    courseOn?: boolean;
    crashActive?: boolean;
    crashReport?: boolean;
    passengerIntegrity?: number;
  } = {},
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('.mode-tabs button')) {
    const id = button.id.replace('mode-', '');
    button.setAttribute('aria-pressed', String(id === mode));
  }
  const parts = root.querySelector<HTMLElement>('#parts-edge');
  const tune = root.querySelector<HTMLElement>('#tune-sheet');
  const hud = root.querySelector<HTMLElement>('#drive-hud');
  const readyBtn = root.querySelector<HTMLElement>('#ready-drive');
  if (parts) parts.hidden = mode !== 'bench';
  if (tune) tune.hidden = mode !== 'tune';
  if (hud) hud.hidden = mode !== 'drive';
  const driveReady = ready;
  const driveStatus = root.querySelector<HTMLElement>('#drive-status');
  const driveHints = root.querySelector<HTMLElement>('.drive-hints');
  const driveConsole = root.querySelector<HTMLElement>('#drive-console');
  const hideDriveChrome = (mode === 'drive' && !driveReady) || Boolean(extras.crashActive);
  if (driveStatus) driveStatus.hidden = hideDriveChrome;
  if (driveConsole) driveConsole.hidden = hideDriveChrome;
  const touchDrive = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 760;
  if (driveHints) driveHints.hidden = hideDriveChrome || touchDrive;
  if (readyBtn) readyBtn.hidden = !(mode === 'bench' && ready);

  for (const group of TRAY_GROUPS) {
    const slot = root.querySelector<HTMLElement>(`[data-group="${group.id}"]`);
    if (!slot) continue;
    const remaining = remainingInGroup(group, state.a);
    slot.dataset.fitted = remaining.length ? 'false' : 'true';
    const label = slot.querySelector('span');
    const fitted = remaining.length === 0;
    if (label) label.innerHTML = `${group.label}${fitted ? '<i class="fit-mark"> ✓</i>' : ''}`;
  }

  for (const [key, value] of Object.entries(state.p)) {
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
    if (label) {
      label.textContent =
        key === 'axleClearance' || key === 'pushImpulse' || key === 'wheelRadius' ? value.toFixed(2) : String(value);
    }
  }

  const manual = root.querySelector<HTMLElement>('#manual-sheet');
  const showManual = manualOpen && mode === 'bench';
  if (manual) manual.hidden = !showManual;
  const toggle = root.querySelector<HTMLButtonElement>('#manual-toggle');
  if (toggle) {
    toggle.textContent = 'Manual';
    toggle.setAttribute('aria-pressed', String(showManual));
  }
  if (showManual) {
    renderManualStep(root, manualStep);
    const next = root.querySelector<HTMLButtonElement>('#manual-next');
    const prev = root.querySelector<HTMLButtonElement>('#manual-prev');
    if (prev) {
      prev.hidden = manualStep <= 0;
      prev.textContent = `← Step ${manualStep}`;
    }
    if (next) {
      const last = manualStep >= 5;
      next.disabled = last && !ready;
      next.dataset.action = last && ready ? 'drive' : 'next';
      next.textContent = last ? 'Drive the car →' : 'Next step →';
    }
  }

  const chip = root.querySelector<HTMLElement>('#spec-chip');
  if (chip) {
    chip.hidden = !inspected;
    const name = root.querySelector('#spec-name');
    const note = root.querySelector('#spec-note');
    if (name) name.textContent = inspected?.name ?? '';
    if (note) note.textContent = inspected?.note ?? '';
  }

  const status = root.querySelector('#drive-status');
  if (status) {
    status.textContent = `Steering ${drive.steer.toFixed(0)}° · Speed ${(Math.abs(drive.speed) / 1000).toFixed(1)} m/s`;
  }
  const hints = root.querySelector('#drive-hints, .drive-hints');
  if (hints) {
    hints.textContent = 'Drag wheel & press pedals — or use W A S D · Space to brake';
  }
  if (mode !== 'drive' || !driveReady || extras.crashActive) resetDriveConsole(root);
  else syncDriveConsole(root, drive, readDriveKeys());
  const place = root.querySelector<HTMLElement>('#place-fallback');
  const placeBtn = root.querySelector<HTMLButtonElement>('#place-part');
  const mobile = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  const showPlace = Boolean(mobile && mode === 'bench' && extras.placeLabel && extras.placeable);
  if (place) place.hidden = !showPlace;
  if (placeBtn && extras.placeLabel) placeBtn.textContent = `Place ${extras.placeLabel} →`;
  const hintEl = root.querySelector<HTMLElement>('#mount-hint');
  if (hintEl && showPlace) hintEl.hidden = true;
  if (hintEl && mobile && mode === 'bench' && extras.placeLabel && extras.placeable === false) {
    hintEl.hidden = !hintEl.textContent;
  }
  const reframe = root.querySelector<HTMLElement>('#reframe-cam');
  if (reframe) reframe.hidden = !(mobile && extras.cameraMoved && mode !== 'drive');
  const driveBuilt = mode === 'drive' && ready;
  const courseBtn = root.querySelector<HTMLButtonElement>('#course-toggle');
  const safetyBtn = root.querySelector<HTMLButtonElement>('#safety-test');
  if (courseBtn) {
    courseBtn.hidden = !driveBuilt || Boolean(extras.crashActive);
    courseBtn.setAttribute('aria-pressed', String(Boolean(extras.courseOn)));
    courseBtn.classList.toggle('is-active', Boolean(extras.courseOn));
  }
  if (safetyBtn) safetyBtn.hidden = !driveBuilt || Boolean(extras.crashActive);
  const report = root.querySelector<HTMLElement>('#crash-report');
  if (report) report.hidden = !extras.crashReport;
  const passenger = root.querySelector('#crash-passenger');
  if (passenger && extras.passengerIntegrity !== undefined) {
    passenger.textContent = `${extras.passengerIntegrity}% (mashed)`;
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
