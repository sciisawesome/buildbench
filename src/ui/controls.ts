import type { LabState } from '../state/url';
import { TRAY_GROUPS, nextInGroup, partLabel, remainingInGroup } from '../engine/build-flow';
import { manualMarkup, renderManualStep } from './manual';

export type ChromeMode = 'bench' | 'tune' | 'drive';

export interface ControlHandlers {
  onParam: (key: string, value: number) => void;
  onResetBench: () => void;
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
}

const ICONS: Record<string, string> = {
  chassis: `<svg viewBox="0 0 36 28" aria-hidden="true"><path d="M4 8 H32 V20 H4 Z" fill="none" stroke="#171717"/></svg>`,
  axle: `<svg viewBox="0 0 36 28" aria-hidden="true"><line x1="4" y1="14" x2="32" y2="14" stroke="#171717" stroke-width="2"/></svg>`,
  wheels: `<svg viewBox="0 0 36 28" aria-hidden="true"><circle cx="18" cy="14" r="9" fill="none" stroke="#171717"/><circle cx="18" cy="14" r="3" fill="none" stroke="#171717"/></svg>`,
  knuckles: `<svg viewBox="0 0 36 28" aria-hidden="true"><circle cx="12" cy="14" r="5" fill="none" stroke="#171717"/><path d="M17 14 H30" stroke="#171717"/></svg>`,
  kingpins: `<svg viewBox="0 0 36 28" aria-hidden="true"><rect x="15" y="4" width="6" height="20" fill="none" stroke="#171717"/></svg>`,
  rack: `<svg viewBox="0 0 36 28" aria-hidden="true"><path d="M4 12 H32 V18 H4 Z" fill="none" stroke="#171717"/><path d="M8 12 V9 H12 V12 M16 12 V9 H20 V12 M24 12 V9 H28 V12" fill="none" stroke="#171717"/></svg>`,
  links: `<svg viewBox="0 0 36 28" aria-hidden="true"><circle cx="8" cy="14" r="4" fill="none" stroke="#171717"/><circle cx="28" cy="14" r="4" fill="none" stroke="#171717"/><path d="M12 14 H24" stroke="#171717"/></svg>`,
  steer: `<svg viewBox="0 0 36 28" aria-hidden="true"><circle cx="18" cy="10" r="5" fill="none" stroke="#171717"/><line x1="18" y1="15" x2="18" y2="24" stroke="#171717"/></svg>`,
  caps: `<svg viewBox="0 0 36 28" aria-hidden="true"><circle cx="18" cy="14" r="6" fill="none" stroke="#171717"/><circle cx="18" cy="14" r="2.4" fill="none" stroke="#171717"/></svg>`,
};

export function mountChrome(root: HTMLElement, handlers: ControlHandlers): void {
  root.innerHTML = `
    <header class="top-bar">
      <a class="brand-link" href="https://nightlab.dev">← nightlab.dev · BuildBench 01</a>
      <div class="mode-pill" role="tablist" aria-label="Bench modes">
        <button type="button" id="mode-bench" aria-pressed="true">Bench</button>
        <button type="button" id="mode-tune" aria-pressed="false">Tune</button>
        <button type="button" id="mode-drive" aria-pressed="false">Drive</button>
      </div>
      <div class="top-actions">
        <button type="button" class="quiet-btn" id="reset-bench">Reset</button>
        <button type="button" class="manual-toggle" id="manual-toggle">Manual</button>
      </div>
    </header>
    ${manualMarkup()}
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
    <div class="dock-stack" id="dock-stack">
      <button type="button" class="ready-pill" id="ready-drive" hidden>Ready to Drive →</button>
      <div class="bottom-dock" id="bottom-dock">
      <div class="parts-row" id="parts-dock"></div>
      <div class="tune-sliders" id="tune-sliders" hidden>
        ${hairline('maxSteer', 'Steering Lock', 15, 40, 1, 30)}
        ${hairline('axleClearance', 'Bearing Clearance', 0.2, 0.4, 0.05, 0.3)}
        ${hairline('pushImpulse', 'Push Impulse', 0.4, 1.6, 0.05, 1)}
      </div>
      <div class="drive-hud" id="drive-hud" hidden>
        <div class="drive-top">
          <div class="drive-left">
            <svg class="steer-dial" viewBox="0 0 72 72" aria-hidden="true">
              <circle cx="36" cy="36" r="28" fill="none" stroke="#DFD7C8"/>
              <line id="steer-needle" x1="36" y1="36" x2="36" y2="12" stroke="#171717" stroke-width="1.5"/>
            </svg>
            <span id="drive-status">0° · 0 mm/s · ready</span>
          </div>
          <span class="drive-hints">W Push · A/D Steer · R Reset</span>
        </div>
        <div class="steer-track">
          <i class="steer-center" aria-hidden="true"></i>
          <input class="steer-bar" id="steer-bar" type="range" min="-1" max="1" step="0.01" value="0" />
        </div>
      </div>
      </div>
    </div>
    <p class="mount-hint" id="mount-hint" hidden></p>
    <p class="copy-status" id="copy-status" hidden></p>
  `;

  const dock = root.querySelector('#parts-dock');
  if (dock) {
    dock.innerHTML = TRAY_GROUPS.map(
      (group) => `
        <button type="button" class="part-slot" data-group="${group.id}" aria-pressed="false">
          <i class="fit-badge" hidden>✓</i>
          ${ICONS[group.id] ?? ''}
          <span>${group.label}</span>
        </button>`,
    ).join('');
  }

  root.querySelector('#mode-bench')?.addEventListener('click', () => handlers.onBench());
  root.querySelector('#mode-tune')?.addEventListener('click', () => handlers.onTune());
  root.querySelector('#mode-drive')?.addEventListener('click', () => handlers.onDrive());
  root.querySelector('#reset-bench')?.addEventListener('click', () => handlers.onResetBench());
  root.querySelector('#manual-toggle')?.addEventListener('click', () => {
    const sheet = root.querySelector<HTMLElement>('#manual-sheet');
    handlers.onManual(Boolean(sheet?.hidden));
  });
  root.querySelector('#manual-prev')?.addEventListener('click', () => handlers.onManualStep(-1));
  root.querySelector('#manual-next')?.addEventListener('click', () => {
    const next = root.querySelector<HTMLButtonElement>('#manual-next');
    if (next?.dataset.action === 'drive') handlers.onReadyDrive();
    else handlers.onManualStep(1);
  });
  root.querySelector('#ready-drive')?.addEventListener('click', () => handlers.onReadyDrive());
  root.querySelector('#spec-remove')?.addEventListener('click', () => handlers.onRemove());
  root.querySelector('#spec-undo')?.addEventListener('click', () => handlers.onUndo());

  root.querySelector('#parts-dock')?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-group]');
    if (btn?.dataset.group) handlers.onPickGroup(btn.dataset.group);
  });
  root.querySelector('#parts-dock')?.addEventListener('pointerdown', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-group]');
    if (btn?.dataset.group) handlers.onDockPointerDown(btn.dataset.group, event as PointerEvent);
  });
  root.querySelector('#manual-parts')?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-dock]');
    if (btn?.dataset.dock) handlers.onPickGroup(btn.dataset.dock);
  });

  for (const input of root.querySelectorAll<HTMLInputElement>('#tune-sliders input')) {
    input.addEventListener('input', () => handlers.onParam(input.dataset.param ?? '', Number(input.value)));
  }
  const steerBar = root.querySelector<HTMLInputElement>('#steer-bar');
  steerBar?.addEventListener('input', () => handlers.onSteer(Number(steerBar.value)));
  steerBar?.addEventListener('pointerup', () => handlers.onSteer(0));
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
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('.mode-pill button')) {
    const id = button.id.replace('mode-', '');
    button.setAttribute('aria-pressed', String(id === mode));
  }
  const parts = root.querySelector<HTMLElement>('#parts-dock');
  const tune = root.querySelector<HTMLElement>('#tune-sliders');
  const hud = root.querySelector<HTMLElement>('#drive-hud');
  const readyBtn = root.querySelector<HTMLElement>('#ready-drive');
  if (parts) parts.hidden = mode !== 'bench';
  if (tune) tune.hidden = mode !== 'tune';
  if (hud) hud.hidden = mode !== 'drive';
  if (readyBtn) readyBtn.hidden = !(mode === 'bench' && ready);

  for (const group of TRAY_GROUPS) {
    const slot = root.querySelector<HTMLElement>(`[data-group="${group.id}"]`);
    if (!slot) continue;
    const remaining = remainingInGroup(group, state.a);
    slot.dataset.fitted = remaining.length ? 'false' : 'true';
    const label = slot.querySelector('span');
    if (label) label.textContent = group.label;
    const badge = slot.querySelector<HTMLElement>('.fit-badge');
    if (badge) badge.hidden = remaining.length > 0;
  }

  for (const [key, value] of Object.entries(state.p)) {
    const input = root.querySelector<HTMLInputElement>(`input[data-param="${key}"]`);
    if (input && Number(input.value) !== value) input.value = String(value);
    const label = root.querySelector(`[data-value-for="${key}"]`);
    if (label) label.textContent = key === 'axleClearance' || key === 'pushImpulse' ? value.toFixed(2) : String(value);
  }

  const manual = root.querySelector<HTMLElement>('#manual-sheet');
  if (manual) manual.hidden = !manualOpen;
  const toggle = root.querySelector('#manual-toggle');
  if (toggle) toggle.textContent = manualOpen ? `Manual · ${manualStep + 1}/6` : 'Manual';
  if (manualOpen) {
    renderManualStep(root, manualStep);
    const next = root.querySelector<HTMLButtonElement>('#manual-next');
    if (next) {
      const last = manualStep >= 5;
      next.disabled = last && !ready;
      next.dataset.action = last && ready ? 'drive' : 'next';
      next.textContent = last && ready ? 'Drive →' : 'Next →';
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

  const needle = root.querySelector<SVGLineElement>('#steer-needle');
  if (needle) {
    const rad = ((drive.steer / 45) * 40 * Math.PI) / 180;
    needle.setAttribute('x2', String(36 + Math.sin(rad) * 24));
    needle.setAttribute('y2', String(36 - Math.cos(rad) * 24));
  }
  const status = root.querySelector('#drive-status');
  if (status) {
    const mag = Math.abs(drive.speed);
    const motion = mag > 0.5 ? `${mag.toFixed(0)} mm/s coasting` : '0 mm/s · ready';
    status.textContent = `${drive.steer.toFixed(0)}° · ${motion}`;
  }
  const steerBar = root.querySelector<HTMLInputElement>('#steer-bar');
  if (steerBar && document.activeElement !== steerBar) {
    const next = String(Math.max(-1, Math.min(1, drive.steer / 45)));
    if (steerBar.value !== next) steerBar.value = next;
  }
}

export function groupPickId(groupId: string, installed: readonly string[]): string | null {
  const group = TRAY_GROUPS.find((item) => item.id === groupId);
  if (!group) return null;
  return nextInGroup(group, installed);
}

export { partLabel };
