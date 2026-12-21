import type { LabState } from '../state/url';
import {
  ALL_INSTANCE_IDS,
  TRAY_GROUPS,
  buildWhisper,
  nextInGroup,
  nextOpenPart,
  partLabel,
  remainingInGroup,
  stepCaption,
} from '../engine/build-flow';
import { bindDriveConsole, driveConsoleMarkup, resetDriveConsole, syncDriveConsole } from './drive-console';

export type ChromeMode = 'build' | 'drive';

export interface ControlHandlers {
  onResetBench: () => void;
  onDrive: () => void;
  onBuild: () => void;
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
        <button type="button" id="mode-drive" aria-pressed="false" disabled>Drive</button>
      </div>
      <div class="top-actions">
        <button type="button" class="quiet-btn btn-secondary reframe-link" id="reframe-cam" hidden>Reframe</button>
        <button type="button" class="quiet-btn btn-secondary" id="instant-build">Instant Build</button>
        <button type="button" class="quiet-btn btn-secondary" id="reset-bench">Reset</button>
      </div>
    </header>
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
      <div class="build-copy">
        <p id="build-step">1 / 20 · Chassis floor</p>
        <p id="build-caption">The chassis floor is the birch plate that holds every axle mount and sets how far apart the wheels sit.</p>
      </div>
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
      <p id="stunt-stats">Potatoes Bowled: 0 / 15 · Best Jump: 0.0m</p>
    </div>
    <div class="stunt-complete" id="stunt-complete" hidden>
      <p id="stunt-complete-copy">Desk Survived · 0/15 Potatoes Bowled</p>
      <button type="button" class="btn-primary" id="run-again">Run Again</button>
    </div>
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
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#instant-build')?.addEventListener('click', () => handlers.onInstant());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());
  root.querySelector('#place-part')?.addEventListener('click', () => handlers.onPlace());
  root.querySelector('#spec-remove')?.addEventListener('click', () => handlers.onRemove());
  root.querySelector('#spec-undo')?.addEventListener('click', () => handlers.onUndo());
  root.querySelector('#reassemble')?.addEventListener('click', () => handlers.onReassemble());
  root.querySelector('#run-again')?.addEventListener('click', () => handlers.onRunAgain());

  bindDockGestures(root, handlers);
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
  } = {},
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('.mode-tabs button')) {
    const id = button.id.replace('mode-', '');
    button.setAttribute('aria-pressed', String(id === mode));
    if (id === 'drive') button.disabled = !extras.unlocked;
  }
  const parts = root.querySelector<HTMLElement>('#parts-edge');
  const whisper = root.querySelector<HTMLElement>('#build-whisper');
  const hud = root.querySelector<HTMLElement>('#drive-hud');
  const stuntBar = root.querySelector<HTMLElement>('#stunt-bar');
  const complete = root.querySelector<HTMLElement>('#stunt-complete');
  if (parts) parts.hidden = mode !== 'build';
  if (whisper) whisper.hidden = mode !== 'build';
  if (hud) hud.hidden = mode !== 'drive' || Boolean(extras.crashed) || Boolean(extras.completed);
  if (stuntBar) stuntBar.hidden = !(mode === 'drive' && extras.crashed);
  if (complete) complete.hidden = !(mode === 'drive' && extras.completed);

  for (const group of TRAY_GROUPS) {
    const slot = root.querySelector<HTMLElement>(`[data-group="${group.id}"]`);
    if (!slot) continue;
    const remaining = remainingInGroup(group, state.a);
    slot.dataset.fitted = remaining.length ? 'false' : 'true';
    const label = slot.querySelector('span');
    if (label) label.innerHTML = `${group.label}${remaining.length === 0 ? '<i class="fit-mark"> ✓</i>' : ''}`;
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
  const caption = root.querySelector('#build-caption');
  if (caption) caption.textContent = stepCaption(state.a);
  const placeBtn = root.querySelector<HTMLButtonElement>('#place-part');
  const next = nextOpenPart(state.a);
  if (placeBtn) {
    placeBtn.hidden = !next;
    placeBtn.textContent = next ? `Place ${partLabel(next)}` : 'Complete';
    placeBtn.disabled = Boolean(next && extras.placeable === false && extras.placeLabel);
  }

  const status = root.querySelector('#drive-status');
  if (status) status.textContent = `Steering ${drive.steer.toFixed(0)}° · Speed ${(Math.abs(drive.speed) / 32).toFixed(1)} m/s`;
  if (mode !== 'drive' || !ready || extras.crashed || extras.completed) resetDriveConsole(root);
  else syncDriveConsole(root, drive, readDriveKeys());

  const stats = root.querySelector('#stunt-stats');
  if (stats) stats.textContent = `Potatoes Bowled: ${extras.bowled ?? 0} / 15 · Best Jump: ${(extras.bestJump ?? 0).toFixed(1)}m`;
  const done = root.querySelector('#stunt-complete-copy');
  if (done) done.textContent = `Desk Survived · ${extras.bowled ?? 0}/15 Potatoes Bowled`;

  const reframe = root.querySelector<HTMLElement>('#reframe-cam');
  const mobile = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  if (reframe) reframe.hidden = !(mobile && extras.cameraMoved && mode === 'build');
  void ALL_INSTANCE_IDS;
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
