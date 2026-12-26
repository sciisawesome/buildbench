import { prefersReducedMotion, type HandoverPhase } from '../engine/handover';
import type { LabState } from '../state/url';
import { allInstalled, partLabel } from '../engine/build-flow';
import { BUILD_STEPS, CARDS, cardsFor, currentStep } from '../engine/build-steps';
import { MADE_BY, STUDIO_NAME } from '../brand';
import { EGG_GOAL } from '../engine/run';
import { driveConsoleMarkup, turnWheel } from './thumb-steer';

export type ChromeMode = 'build' | 'drive';

export interface ControlHandlers {
  onResetBench: () => void;
  onDrive: () => void;
  onBuild: () => void;
  onPickCard: (id: string) => void;
  /** Someone swiped the cards sideways, looking for more of them. */
  onSwipeCards: () => void;
  onReframe: () => void;
  onRunAgain: () => void;
  onInstantBuild: () => void;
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
        <a class="brand-link" href="https://nightlab.dev"><img src="${import.meta.env.BASE_URL}notanegg.png" alt="" width="58" height="46" draggable="false" /><span>${STUDIO_NAME}</span></a>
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
      <div class="build-line">
        <p id="build-line">Tap the missing part</p>
        <button type="button" id="instant-build" hidden>Instant build</button>
      </div>
      <p class="quiet-label" id="build-says" role="status"></p>
    </div>
    <p class="egg-count" id="egg-count" hidden></p>
    <p class="race-clock" id="race-clock" hidden></p>
    <div class="drive-hud" id="drive-hud" hidden>${driveConsoleMarkup()}</div>
    <div class="takeover" id="takeover" role="status" hidden>
      <p>Hit ${EGG_GOAL} eggs, fast!</p>
      <p class="takeover-how">${coarse() ? 'Slide your thumb to steer' : 'Steer with ← →'}</p>
    </div>
    <div class="finale" id="finale" role="status" hidden>
      <p class="finale-line">Not an egg.</p>
      <p class="finale-count" id="finale-count"></p>
      <button type="button" id="run-again">Drive again</button>
    </div>
  `;

  root.querySelector('#mode-build')?.addEventListener('click', () => handlers.onBuild());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#reframe-cam')?.addEventListener('click', () => handlers.onReframe());
  root.querySelector('#instant-build')?.addEventListener('click', () => handlers.onInstantBuild());
  root.querySelector('#run-again')?.addEventListener('click', () => handlers.onRunAgain());

  bindCards(root, handlers);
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
  }
  for (const slot of dock.querySelectorAll<HTMLElement>('.part-slot')) {
    slot.classList.toggle('is-hopping', hopping && slot.dataset.card === step.card);
  }
}

/** A finger is never quite still, so a touch that moves less than this is a tap. */
const TAP_SLACK = 24;

/**
 * A tap picks a card. A part dragged up follows the finger, and letting go picks it too.
 * There are no more cards to the side, so a sideways swipe only makes the row give a little and spring back.
 */
function bindCards(root: HTMLElement, handlers: ControlHandlers): void {
  const tray = root.querySelector<HTMLElement>('#parts-edge');
  const dock = root.querySelector<HTMLElement>('#parts-dock');
  if (!tray || !dock) return;
  let held: { slot: HTMLElement | null; pointer: number; x: number; y: number; lifted: boolean } | null = null;
  let handled = false;
  const slotAt = (event: Event) => (event.target as Element | null)?.closest?.<HTMLElement>('.part-slot') ?? null;
  const pick = (slot: HTMLElement | null) => {
    if (slot?.dataset.card) handlers.onPickCard(slot.dataset.card);
  };
  const move = (el: HTMLElement | null | undefined, x: number, y: number, springs = false) => {
    if (!el) return;
    el.classList.toggle('is-springing', springs);
    el.style.translate = x || y ? `${x}px ${y}px` : '';
  };
  const pictureOf = (slot: HTMLElement | null) => slot?.querySelector<HTMLElement>('.part-picture');

  tray.addEventListener('pointerdown', (event) => {
    handled = false;
    if (held || event.button !== 0) return;
    held = { slot: slotAt(event), pointer: event.pointerId, x: event.clientX, y: event.clientY, lifted: false };
  });
  window.addEventListener('pointermove', (event) => {
    if (!held || held.pointer !== event.pointerId) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (held.slot && dy < -TAP_SLACK) held.lifted = true;
    if (held.lifted) {
      move(dock, 0, 0, true);
      move(pictureOf(held.slot), dx, dy);
    } else {
      move(dock, Math.max(-28, Math.min(28, dx * 0.3)), 0);
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (!held || held.pointer !== event.pointerId) return;
    const { slot, x, y, lifted } = held;
    held = null;
    // The click that follows belongs to this same touch.
    handled = true;
    const picked = lifted ? y - event.clientY > TAP_SLACK : Math.hypot(event.clientX - x, event.clientY - y) <= TAP_SLACK;
    move(dock, 0, 0, true);
    move(pictureOf(slot), 0, 0, !picked);
    if (picked) pick(slot);
    else if (!lifted) handlers.onSwipeCards();
  });
  window.addEventListener('pointercancel', (event) => {
    if (!held || held.pointer !== event.pointerId) return;
    move(dock, 0, 0, true);
    move(pictureOf(held.slot), 0, 0, true);
    held = null;
  });
  // Keeps Safari from turning the swipe into a page bounce, which would take the finger away from the card.
  tray.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
  // Keyboards and screen readers click without a finger.
  dock.addEventListener('click', (event) => {
    if (!handled) pick(slotAt(event));
    handled = false;
  });
}

/** Holding a finger down opens no menu and selects no text. */
function guardTouchTree(root: HTMLElement): void {
  const prevent = (event: Event) => event.preventDefault();
  root.addEventListener('contextmenu', prevent);
  root.addEventListener('selectstart', prevent);
}

function coarse(): boolean {
  return window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
}

export function syncChrome(
  root: HTMLElement,
  state: LabState,
  mode: ChromeMode,
  inspected: { name: string; note: string } | null,
  extras: {
    cameraMoved?: boolean;
    unlocked?: boolean;
    /** Someone who has built the car before may skip the building. */
    builtBefore?: boolean;
    hopping?: boolean;
    /** Eggs knocked off the road on this run. */
    eggs?: number;
    /** Seconds the race has taken so far. */
    clock?: number;
    best?: number | null;
    newBest?: boolean;
    /** How far the steering is turned, from -1 to 1. */
    steer?: number;
    /** The car has run into the giant egg. */
    bumped?: boolean;
    /** The giant egg is open and the joke is told. */
    finale?: boolean;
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
  const instant = root.querySelector<HTMLElement>('#instant-build');
  if (instant && !finished) instant.hidden = !extras.builtBefore;
  if (hud) hud.hidden = mode !== 'drive' || Boolean(extras.bumped);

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
  const eggs = `${extras.eggs ?? 0} of ${EGG_GOAL} eggs`;
  const count = root.querySelector<HTMLElement>('#egg-count');
  if (count) {
    count.hidden = mode !== 'drive' || Boolean(extras.bumped);
    if (count.textContent !== eggs) {
      count.textContent = eggs;
      if (extras.eggs && !prefersReducedMotion()) count.animate([{ scale: 1.3 }, { scale: 1 }], { duration: 260, easing: 'ease-out' });
    }
  }
  const clock = root.querySelector<HTMLElement>('#race-clock');
  if (clock) {
    clock.hidden = mode !== 'drive' || Boolean(extras.bumped);
    clock.textContent = (extras.clock ?? 0).toFixed(1);
  }
  const finale = root.querySelector<HTMLElement>('#finale');
  if (finale) finale.hidden = mode !== 'drive' || !extras.finale;
  const score = root.querySelector('#finale-count');
  if (score && extras.finale) {
    const time = `${EGG_GOAL} eggs in ${(extras.clock ?? 0).toFixed(1)}s`;
    score.textContent = extras.newBest ? `${time}, your best yet!` : `${time}. Best: ${(extras.best ?? 0).toFixed(1)}s`;
  }
  if (mode === 'drive') turnWheel(root, extras.steer ?? 0);

  const reframe = root.querySelector<HTMLElement>('#reframe-cam');
  if (reframe) reframe.hidden = !(coarse() && extras.cameraMoved && mode === 'build');
}

export { partLabel };
