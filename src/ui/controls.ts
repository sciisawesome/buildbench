import { prefersReducedMotion, type HandoverPhase } from '../engine/handover';
import type { LabState } from '../state/url';
import { allInstalled, partLabel } from '../engine/build-flow';
import { BUILD_STEPS, CARDS, cardsFor, currentStep } from '../engine/build-steps';
import { MADE_BY, STUDIO_NAME } from '../brand';
import { formatLapTime } from '../engine/kart';
import { bindDriveConsole, driveConsoleMarkup, resetDriveConsole, syncDriveConsole } from './drive-console';

export type ChromeMode = 'build' | 'drive';

export interface ControlHandlers {
  onResetBench: () => void;
  onDrive: () => void;
  onBuild: () => void;
  onPickCard: (id: string) => void;
  onSteer: (value: number) => void;
  onSteerDirect: (direct: boolean) => void;
  onThrottle: (value: number) => void;
  onPedals?: (gas: boolean, brake: boolean) => void;
  onReframe: () => void;
  onReassemble: () => void;
  onRunAgain: () => void;
}

const CARD_SLOT = `
        <button type="button" class="part-slot">
          <canvas class="part-picture" aria-hidden="true"></canvas>
          <span></span>
        </button>`;

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <header class="top-bar">
      <div class="brand-lockup">
        <a class="brand-link" href="https://nightlab.dev"><span>← ${STUDIO_NAME}</span></a>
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
    <p class="maker-mark">${MADE_BY}</p>
    <p class="banner" id="remix-banner" hidden>Remixing a shared build</p>
    <p class="banner notice" id="notice" hidden></p>
    <div class="build-whisper" id="build-whisper" hidden>
      <article class="step-card" id="step-card" hidden>
        <p id="build-step"></p>
        <p id="build-caption"></p>
      </article>
    </div>
    <div class="parts-edge" id="parts-edge">
      <div class="parts-row" id="parts-dock">${CARD_SLOT.repeat(3)}</div>
      <p class="build-dots" id="build-dots" role="img">${'<i></i>'.repeat(BUILD_STEPS.length)}</p>
      <p class="quiet-label" id="build-says" role="status"></p>
    </div>
    <div class="lap-chip" id="lap-chip" hidden>
      <span id="lap-readout">Lap 1 · 00:00.0</span>
      <span id="lap-best" hidden>Best 00:00.0</span>
    </div>
    <div class="drive-hud" id="drive-hud" hidden>
      <p class="drive-keys" id="drive-keys" hidden>W/↑ gas · S/↓ brake · A D or ← → steer</p>
      ${driveConsoleMarkup()}
    </div>
    <p class="takeover" id="takeover" role="status" hidden>Your turn!</p>
  `;

  root.querySelector('#mode-build')?.addEventListener('click', () => handlers.onBuild());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());

  bindCards(root, handlers);
  bindDriveConsole(root, handlers);
  guardTouchTree(root);
}

let pictures: ReadonlyMap<string, HTMLCanvasElement> = new Map();

/** Pictures of every card, drawn once from the real parts. */
export function setCardPictures(drawn: ReadonlyMap<string, HTMLCanvasElement>): void {
  pictures = drawn;
  for (const slot of document.querySelectorAll<HTMLElement>('.part-slot')) drawCard(slot, slot.dataset.card ?? '');
}

function drawCard(slot: HTMLElement, id: string): void {
  const picture = pictures.get(id);
  const canvas = slot.querySelector<HTMLCanvasElement>('.part-picture');
  if (!picture || !canvas) return;
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
}

/** Deals the three cards of the current step. The row slides in again only when the step changes. */
function syncCards(root: HTMLElement, installed: readonly string[], hopping: boolean): void {
  const dock = root.querySelector<HTMLElement>('#parts-dock');
  const step = currentStep(installed);
  if (!dock || !step) return;
  const done = BUILD_STEPS.indexOf(step);
  if (dock.dataset.step !== step.card) {
    dock.dataset.step = step.card;
    [...dock.querySelectorAll<HTMLElement>('.part-slot')].forEach((slot, i) => {
      const id = cardsFor(step)[i]!;
      slot.dataset.card = id;
      slot.querySelector('span')!.textContent = CARDS[id].label;
      drawCard(slot, id);
      slot.getAnimations().forEach((animation) => animation.cancel());
      if (done > 0 && !prefersReducedMotion()) {
        slot.animate(
          [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }],
          { duration: 220, delay: i * 45, easing: 'cubic-bezier(.2,.9,.3,1.2)', fill: 'backwards' },
        );
      }
    });
    const dots = root.querySelector<HTMLElement>('#build-dots');
    dots?.setAttribute('aria-label', `${done} of ${BUILD_STEPS.length} on the car`);
    dots?.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('is-on', i < done));
  }
  for (const slot of dock.querySelectorAll<HTMLElement>('.part-slot')) {
    slot.classList.toggle('is-hopping', hopping && slot.dataset.card === step.card);
  }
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

/** A tap picks a card. Dragging it up onto the car and letting go does the same. */
function bindCards(root: HTMLElement, handlers: ControlHandlers): void {
  const dock = root.querySelector<HTMLElement>('#parts-dock');
  if (!dock) return;
  let held: { id: string; pointer: number; y: number } | null = null;
  const cardAt = (event: Event) => (event.target as Element | null)?.closest?.<HTMLElement>('.part-slot')?.dataset.card;

  dock.addEventListener('pointerdown', (event) => {
    const id = cardAt(event);
    held = id ? { id, pointer: event.pointerId, y: event.clientY } : null;
  });
  window.addEventListener('pointerup', (event) => {
    if (!held || held.pointer !== event.pointerId) return;
    const { id, y } = held;
    held = null;
    if (y - event.clientY > 60) handlers.onPickCard(id);
  });
  window.addEventListener('pointercancel', () => {
    held = null;
  });
  dock.addEventListener('click', (event) => {
    const id = cardAt(event);
    if (id) handlers.onPickCard(id);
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
    cameraMoved?: boolean;
    unlocked?: boolean;
    crashed?: boolean;
    completed?: boolean;
    bowled?: number;
    bestJump?: number;
    hopping?: boolean;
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

  if (mode === 'build') syncCards(root, state.a, Boolean(extras.hopping));

  const step = root.querySelector('#build-step');
  const caption = root.querySelector('#build-caption');
  const card = root.querySelector<HTMLElement>('#step-card');
  if (mode === 'build' && inspected && handover === 'idle') {
    if (card) card.hidden = false;
    if (step) step.textContent = inspected.name;
    if (caption) caption.textContent = inspected.note;
  } else {
    if (card) card.hidden = true;
    if (step) step.textContent = '';
    if (caption) caption.textContent = '';
  }
  if (whisper) whisper.hidden = mode !== 'build' || !inspected || handover !== 'idle';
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

export { partLabel };
