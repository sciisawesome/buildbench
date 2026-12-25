import type { HandoverPhase } from '../engine/handover';
import type { LabState } from '../state/url';
import {
  ALL_INSTANCE_IDS,
  TRAY_GROUPS,
  allInstalled,
  groupCanSeat,
  nextInGroup,
  partLabel,
  remainingInGroup,
  trayCue,
} from '../engine/build-flow';
import { formatLapTime } from '../engine/kart';
import { bindDriveConsole, driveConsoleMarkup, resetDriveConsole, syncDriveConsole } from './drive-console';

export type ChromeMode = 'build' | 'drive';

export interface ControlHandlers {
  onResetBench: () => void;
  onDrive: () => void;
  onBuild: () => void;
  onPickGroup: (groupId: string) => void;
  onDockPointerDown: (groupId: string, event: PointerEvent) => void;
  onRemove: () => void;
  onUndo: () => void;
  onSteer: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
  onThrottle: (value: number) => void;
  onPedals?: (gas: boolean, brake: boolean) => void;
  onPlace: () => void;
  onReframe: () => void;
  onReassemble: () => void;
  onRunAgain: () => void;
}

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <header class="top-bar">
      <div class="brand-lockup">
        <a class="brand-link" href="https://nightlab.dev"><span>← Multi Potato Heads</span></a>
      </div>
      <div class="mode-tabs" role="tablist" aria-label="Bench modes">
        <button type="button" id="mode-build" aria-pressed="true">Build</button>
        <button type="button" id="mode-drive" aria-pressed="false" disabled>Drive</button>
      </div>
      <div class="top-actions">
        <button type="button" class="quiet-btn reframe-link" id="reframe-cam" hidden>Reframe</button>
        <button type="button" class="quiet-btn" id="reset-bench">Reset</button>
      </div>
    </header>
    <h1 class="brand-title"><span>No. 1</span> How to Build a Car</h1>
    <p class="banner" id="remix-banner" hidden>Remixing a shared build</p>
    <p class="banner notice" id="notice" hidden></p>
    <div class="build-whisper" id="build-whisper" hidden>
      <article class="step-card" id="step-card" hidden>
        <p id="build-step"></p>
        <p id="build-caption"></p>
        <div class="spec-actions" id="step-actions" hidden>
          <button type="button" class="btn-secondary" id="spec-remove">Remove</button>
          <button type="button" class="btn-secondary" id="spec-undo">Undo</button>
        </div>
      </article>
      <button type="button" class="place-cta btn-primary" id="place-part" hidden></button>
    </div>
    <div class="parts-edge" id="parts-edge">
      <p class="tray-cue" id="tray-cue">Tap a part that can go on now.</p>
      <div class="parts-row" id="parts-dock"></div>
    </div>
    <div class="lap-chip" id="lap-chip" hidden>
      <span id="lap-readout">Lap 1 · 00:00.0</span>
      <span id="lap-best" hidden>Best 00:00.0</span>
    </div>
    <div class="drive-hud" id="drive-hud" hidden>
      <p class="drive-keys" id="drive-keys" hidden>W/↑ gas · S/↓ brake · A D or ← → steer</p>
      ${driveConsoleMarkup()}
    </div>
    <p class="mount-hint" id="mount-hint" hidden></p>
    <p class="takeover" id="takeover" role="status" hidden>Your turn!</p>
  `;

  const dock = root.querySelector('#parts-dock');
  if (dock) {
    dock.innerHTML = TRAY_GROUPS.map(
      (group) => `
        <button type="button" class="part-slot" data-group="${group.id}" aria-pressed="false">
          <canvas class="part-picture" aria-hidden="true"></canvas>
          <span>${group.label}</span>
        </button>`,
    ).join('');
  }

  root.querySelector('#mode-build')?.addEventListener('click', () => handlers.onBuild());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());
  root.querySelector('#place-part')?.addEventListener('click', () => handlers.onPlace());
  root.querySelector('#spec-remove')?.addEventListener('click', () => handlers.onRemove());
  root.querySelector('#spec-undo')?.addEventListener('click', () => handlers.onUndo());

  bindDockGestures(root, handlers);
  bindDriveConsole(root, handlers);
  guardTouchTree(root);
}

const FIT_MARK = '<svg class="fit-mark" viewBox="0 0 12 12" role="img" aria-label="on the car"><path d="M2 6.5 4.8 9.3 10 3.2"/></svg>';

/** The parts shown in each tray group's picture. */
const PICTURED_PART: Record<string, readonly string[]> = {
  chassis: ['chassis'],
  axle: ['susp-fl'],
  steer: ['motor'],
  rack: ['rack'],
  column: ['column'],
  links: ['link-l'],
  kingpins: ['kingpin-l'],
  knuckles: ['knuckle-l'],
  wheel: ['steer-wheel'],
  caps: ['rotor-fl', 'caliper-fl'],
  body: ['body'],
  wheels: ['wheel-rr', 'hub-rr'],
};

export function partPictures(root: HTMLElement): Array<{ parts: readonly string[]; canvas: HTMLCanvasElement }> {
  return [...root.querySelectorAll<HTMLElement>('[data-group]')].flatMap((slot) => {
    const parts = PICTURED_PART[slot.dataset.group ?? ''];
    const canvas = slot.querySelector<HTMLCanvasElement>('.part-picture');
    return parts && canvas ? [{ parts, canvas }] : [];
  });
}

/** Hand-lettered digits have different widths, so each gets an equal cell to keep the clock still. */
function setReadout(el: Element, text: string): void {
  if (el.textContent === text) return;
  el.replaceChildren(
    ...text.split(/(\d)/).filter(Boolean).map((piece) => {
      if (!/\d/.test(piece)) return piece;
      const digit = document.createElement('i');
      digit.textContent = piece;
      return digit;
    }),
  );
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

/** Once its wheels are on, or near the end, the car already looks finished, so say what it still needs. */
function groupsLeft(installed: readonly string[]): string {
  const left = TRAY_GROUPS.filter((group) => remainingInGroup(group, installed).length > 0);
  const wheelsOn = !left.some((group) => group.id === 'wheels');
  return wheelsOn || left.length <= 3 ? `Still to go: ${left.map((group) => group.label).join(', ')}` : '';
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
    inspectActions?: boolean;
    neededGroup?: string | null;
    selected?: string | null;
    lap?: { lap: number; time: number; best: number | null };
    boost?: boolean;
    keyHint?: boolean;
    handover?: HandoverPhase;
    hideTray?: boolean;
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
  const finished = allInstalled(state.a);
  const handover = extras.handover ?? 'idle';
  const leaving = handover === 'settle' || handover === 'squat';
  const hideTray = Boolean(extras.hideTray) || (finished && !leaving) || (handover !== 'idle' && !leaving);
  if (parts) parts.hidden = mode !== 'build' || hideTray;
  if (hud) hud.hidden = mode !== 'drive';

  if (mode === 'build') {
    for (const group of TRAY_GROUPS) {
      const slot = root.querySelector<HTMLElement>(`[data-group="${group.id}"]`);
      if (!slot) continue;
      const remaining = remainingInGroup(group, state.a);
      const fitted = remaining.length === 0;
      const ready = !fitted && groupCanSeat(group.id, state.a);
      slot.dataset.fitted = fitted ? 'true' : 'false';
      slot.dataset.ready = ready ? 'true' : 'false';
      slot.dataset.needed = extras.neededGroup === group.id ? 'true' : 'false';
      slot.setAttribute(
        'aria-pressed',
        extras.selected && (group.instances as readonly string[]).includes(extras.selected) ? 'true' : 'false',
      );
      const label = slot.querySelector('span');
      if (label) label.innerHTML = `${group.label}${fitted ? FIT_MARK : ''}`;
    }
  }

  const step = root.querySelector('#build-step');
  const caption = root.querySelector('#build-caption');
  const actions = root.querySelector<HTMLElement>('#step-actions');
  const card = root.querySelector<HTMLElement>('#step-card');
  if (mode === 'build' && inspected && handover === 'idle') {
    if (card) card.hidden = false;
    if (step) step.textContent = inspected.name;
    if (caption) caption.textContent = inspected.note;
    if (actions) actions.hidden = !extras.inspectActions;
  } else {
    if (card) card.hidden = true;
    if (step) step.textContent = '';
    if (caption) caption.textContent = '';
    if (actions) actions.hidden = true;
  }
  const placeBtn = root.querySelector<HTMLButtonElement>('#place-part');
  if (placeBtn) {
    placeBtn.hidden = true;
    placeBtn.textContent = '';
    placeBtn.dataset.action = '';
    placeBtn.classList.remove('is-drive');
    placeBtn.disabled = false;
  }
  if (whisper) whisper.hidden = mode !== 'build' || !inspected || handover !== 'idle';
  const cue = root.querySelector<HTMLElement>('#tray-cue');
  if (cue) {
    const left = groupsLeft(state.a);
    const showCue = mode === 'build' && !finished && !inspected && Boolean(extras.selected || left) && handover === 'idle';
    cue.hidden = !showCue;
    cue.textContent = extras.selected ? trayCue(state.a, extras.selected) : left;
  }

  const keysHint = root.querySelector<HTMLElement>('#drive-keys');
  const touchUi = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  if (keysHint) keysHint.hidden = mode !== 'drive' || touchUi || !extras.keyHint;

  const lapChip = root.querySelector<HTMLElement>('#lap-chip');
  const lapReadout = root.querySelector('#lap-readout');
  const lapBest = root.querySelector<HTMLElement>('#lap-best');
  if (lapChip) lapChip.hidden = mode !== 'drive';
  if (lapReadout && extras.lap) setReadout(lapReadout, `Lap ${extras.lap.lap} · ${formatLapTime(extras.lap.time)}`);
  if (lapBest) {
    lapBest.hidden = extras.lap?.best == null;
    if (extras.lap?.best != null) setReadout(lapBest, `Best ${formatLapTime(extras.lap.best)}`);
  }
  document.body.dataset.boost = mode === 'drive' && extras.boost ? '1' : '0';
  if (mode !== 'drive' || !ready) resetDriveConsole(root);
  else syncDriveConsole(root, drive, readDriveKeys());

  const reframe = root.querySelector<HTMLElement>('#reframe-cam');
  const mobile = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  if (reframe) reframe.hidden = !(mobile && extras.cameraMoved && mode === 'build');
  void ALL_INSTANCE_IDS;
}

function readDriveKeys(): { gas: boolean; brake: boolean } {
  return {
    gas: keyIsDown('w') || keyIsDown('ArrowUp') || keyIsDown('arrowup'),
    brake: keyIsDown('s') || keyIsDown('ArrowDown') || keyIsDown('arrowdown'),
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
