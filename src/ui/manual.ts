const SUMI = '#111315';
const ACCENT = '#2F6690';
const PAPER = '#FFFFFF';
const BIRCH = '#E5CBA7';
const METAL = '#D8A64A';
const TIRE = '#E5CBA7';

export interface ManualStep {
  n: number;
  title: string;
  parts: readonly { id: string; label: string }[];
  cue: string;
  add: readonly string[];
}

export const MANUAL_STEPS: readonly ManualStep[] = [
  {
    n: 1,
    title: 'Lay the chassis plate',
    parts: [{ id: 'chassis', label: 'Chassis' }],
    cue: 'Set the birch plate flat so every later part has a true seat.',
    add: ['chassis'],
  },
  {
    n: 2,
    title: 'Seat the rear axle and wheels',
    parts: [
      { id: 'axle', label: 'Rear axle' },
      { id: 'wheels', label: 'Wheels' },
      { id: 'caps', label: 'End caps' },
    ],
    cue: 'Slide the shaft through both hollow bearings, then press each rear wheel on.',
    add: ['rear-axle', 'wheel-rl', 'wheel-rr', 'clip-1', 'clip-2'],
  },
  {
    n: 3,
    title: 'Stand the kingpins and knuckles',
    parts: [
      { id: 'kingpins', label: 'Kingpins' },
      { id: 'knuckles', label: 'Knuckles' },
    ],
    cue: 'Drop each pin through its boss so the knuckle can swing freely.',
    add: ['kingpin-l', 'kingpin-r', 'knuckle-l', 'knuckle-r', 'clip-5', 'clip-6'],
  },
  {
    n: 4,
    title: 'Fit the front wheels',
    parts: [
      { id: 'wheels', label: 'Wheels' },
      { id: 'caps', label: 'End caps' },
    ],
    cue: 'Press each front wheel onto its knuckle stub until the hub sits flush.',
    add: ['wheel-fl', 'wheel-fr', 'clip-3', 'clip-4'],
  },
  {
    n: 5,
    title: 'Slide in the rack and tie-rods',
    parts: [
      { id: 'rack', label: 'Rack' },
      { id: 'links', label: 'Tie-rods' },
    ],
    cue: 'The rack must slide straight before the tie-rods can swing the knuckles.',
    add: ['rack', 'link-l', 'link-r'],
  },
  {
    n: 6,
    title: 'Mesh the steering pinion',
    parts: [{ id: 'steer', label: 'Pinion' }],
    cue: 'Lower the pinion until its teeth meet the rack at a true 90°.',
    add: ['steer-pinion'],
  },
];

export function manualMarkup(): string {
  return `
    <aside class="manual-sheet" id="manual-sheet" hidden>
      <header class="manual-head">
        <p class="sheet-kicker">Studio Manual</p>
        <div class="manual-head-meta">
          <em class="manual-step-num" id="manual-step-num">Step 1 of 6</em>
          <button type="button" class="sheet-close" id="manual-close">Close</button>
        </div>
      </header>
      <div class="manual-body">
        <h2 id="manual-title">Lay the chassis plate</h2>
        <div class="parts-needed" id="manual-parts"></div>
        <div class="diagram-band" id="manual-diagram"></div>
        <p class="manual-cue" id="manual-cue"></p>
        <p class="manual-complete" id="manual-complete" hidden>The pinion is meshed and the car is ready to drive.</p>
        <p class="studio-bridge" id="studio-bridge" hidden>
          No. 1 from Multi Potato Studio — built by one human and six AI bots.
          <a href="https://nightlab.dev">See the studio →</a>
        </p>
      </div>
      <footer class="manual-foot">
        <button type="button" id="manual-prev">← Step 1</button>
        <button type="button" id="manual-next">Next step →</button>
      </footer>
    </aside>
  `;
}

export function renderManualStep(root: HTMLElement, stepIndex: number): void {
  const step = MANUAL_STEPS[Math.max(0, Math.min(MANUAL_STEPS.length - 1, stepIndex))] ?? MANUAL_STEPS[0];
  if (!step) return;
  const num = root.querySelector('#manual-step-num');
  const title = root.querySelector('#manual-title');
  const cue = root.querySelector('#manual-cue');
  const parts = root.querySelector('#manual-parts');
  const diagram = root.querySelector('#manual-diagram');
  const complete = root.querySelector<HTMLElement>('#manual-complete');
  const bridge = root.querySelector<HTMLElement>('#studio-bridge');
  if (num) num.textContent = `Step ${step.n} of 6`;
  if (title) title.textContent = step.title;
  if (cue) cue.textContent = step.cue;
  if (complete) complete.hidden = step.n !== 6;
  if (bridge) bridge.hidden = step.n !== 6;
  if (parts) {
    parts.innerHTML = step.parts
      .map((part) => `<button type="button" data-dock="${part.id}">${part.label}</button>`)
      .join('');
  }
  if (diagram) diagram.innerHTML = drawing(step.n);
}

export function manualStepFromInstalled(installed: readonly string[]): number {
  const have = new Set(installed);
  for (const step of MANUAL_STEPS) {
    if (step.add.some((id) => !have.has(id))) return step.n - 1;
  }
  return MANUAL_STEPS.length - 1;
}

type Pt = { x: number; y: number };

const FRAMES: Record<number, { ox: number; oy: number; scale: number }> = {
  1: { ox: 150, oy: 122, scale: 1.78 },
  2: { ox: 172, oy: 118, scale: 1.42 },
  3: { ox: 128, oy: 124, scale: 1.5 },
  4: { ox: 122, oy: 120, scale: 1.44 },
  5: { ox: 126, oy: 122, scale: 1.5 },
  6: { ox: 124, oy: 126, scale: 1.46 },
};

function iso(step: number, x: number, y: number, z: number): Pt {
  const frame = FRAMES[step] ?? FRAMES[1]!;
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  return {
    x: frame.ox + (x - z) * c * frame.scale,
    y: frame.oy - y * frame.scale + (x + z) * s * frame.scale,
  };
}

function poly(points: Pt[], stroke: string, width: number, fill = 'none'): string {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" />`;
}

function line(a: Pt, b: Pt, stroke: string, width: number, dash = ''): string {
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
}

function ring(step: number, cx: number, cy: number, cz: number, r: number, stroke: string, width: number, fill = 'none'): string {
  const pts: Pt[] = [];
  for (let i = 0; i <= 22; i += 1) {
    const t = (i / 22) * Math.PI * 2;
    pts.push(iso(step, cx, cy + Math.sin(t) * r, cz + Math.cos(t) * r));
  }
  return poly(pts, stroke, width, fill);
}

function wheel(step: number, x: number, z: number, stroke: string, width: number, fill: string): string {
  const outer: Pt[] = [];
  for (let i = 0; i <= 26; i += 1) {
    const t = (i / 26) * Math.PI * 2;
    outer.push(iso(step, x, 16 + Math.sin(t) * 16, z + Math.cos(t) * 16));
  }
  return `${poly(outer, stroke, width, fill)}${ring(step, x, 16, z, 4.4, stroke, 0.9, '#FFFFFF')}`;
}

function arrow(step: number, from: [number, number, number], to: [number, number, number]): string {
  const a = iso(step, from[0], from[1], from[2]);
  const b = iso(step, to[0], to[1], to[2]);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const left = { x: b.x - ux * 7 - uy * 3.4, y: b.y - uy * 7 + ux * 3.4 };
  const right = { x: b.x - ux * 7 + uy * 3.4, y: b.y - uy * 7 - ux * 3.4 };
  return `${line(a, b, ACCENT, 1.5)}${line(b, left, ACCENT, 1.5)}${line(b, right, ACCENT, 1.5)}`;
}

function drawing(step: number): string {
  const ink = (n: number) => (step === n ? ACCENT : SUMI);
  const outer = (n: number) => (step === n ? 1.75 : 1.5);
  const parts: string[] = [];
  if (step >= 1) {
    const deck = [iso(step, -52, 8, -20), iso(step, 52, 8, -20), iso(step, 52, 8, 20), iso(step, -52, 8, 20)];
    const top = [iso(step, -52, 12, -20), iso(step, 52, 12, -20), iso(step, 52, 12, 20), iso(step, -52, 12, 20)];
    parts.push(poly(deck, ink(1), outer(1), step === 1 ? ACCENT : BIRCH));
    parts.push(poly(top, ink(1), 1.5, step === 1 ? '#2F6690' : BIRCH));
    parts.push(ring(step, -40, 16, -16, 5.2, ink(1), 0.9, METAL));
    parts.push(ring(step, -40, 16, 16, 5.2, ink(1), 0.9, METAL));
    if (step === 1) parts.push(arrow(step, [0, 28, 0], [0, 16, 0]));
  }
  if (step >= 2) {
    const z0 = step === 2 ? -36 : -28;
    parts.push(line(iso(step, -40, 16, z0), iso(step, -40, 16, 28), ink(2), outer(2)));
    parts.push(wheel(step, -40, step === 2 ? -38 : -30, ink(2), outer(2), step === 2 ? ACCENT : TIRE));
    parts.push(wheel(step, -40, step === 2 ? 38 : 30, ink(2), outer(2), step === 2 ? ACCENT : TIRE));
    if (step === 2) {
      parts.push(arrow(step, [-40, 16, -52], [-40, 16, -40]));
      parts.push(arrow(step, [-40, 16, 52], [-40, 16, 40]));
    }
  }
  if (step >= 3) {
    const dy = step === 3 ? 14 : 0;
    parts.push(ring(step, 36, 13, -16, 4.8, ink(3), 1.5, METAL));
    parts.push(ring(step, 36, 13, 16, 4.8, ink(3), 1.5, METAL));
    parts.push(line(iso(step, 36, 12 + dy, -16), iso(step, 36, 30 + dy, -16), ink(3), 1.75));
    parts.push(line(iso(step, 36, 12 + dy, 16), iso(step, 36, 30 + dy, 16), ink(3), 1.75));
    parts.push(poly([iso(step, 30, 14 + dy, -20), iso(step, 42, 14 + dy, -20), iso(step, 42, 22 + dy, -12), iso(step, 30, 22 + dy, -12)], ink(3), outer(3), step === 3 ? ACCENT : METAL));
    parts.push(poly([iso(step, 30, 14 + dy, 12), iso(step, 42, 14 + dy, 12), iso(step, 42, 22 + dy, 20), iso(step, 30, 22 + dy, 20)], ink(3), outer(3), step === 3 ? ACCENT : METAL));
    parts.push(line(iso(step, 36, 18 + dy, -16), iso(step, 28, 18 + dy, -28), ink(3), 1.5));
    parts.push(line(iso(step, 36, 18 + dy, 16), iso(step, 28, 18 + dy, 28), ink(3), 1.5));
    if (step === 3) {
      parts.push(arrow(step, [36, 44, -16], [36, 32, -16]));
      parts.push(arrow(step, [36, 44, 16], [36, 32, 16]));
    }
  }
  if (step >= 4) {
    const dz = step === 4 ? 10 : 0;
    parts.push(wheel(step, 36, -30 - dz, ink(4), outer(4), step === 4 ? ACCENT : TIRE));
    parts.push(wheel(step, 36, 30 + dz, ink(4), outer(4), step === 4 ? ACCENT : TIRE));
    if (step === 4) parts.push(arrow(step, [36, 16, -50], [36, 16, -34]));
  }
  if (step >= 5) {
    const dx = step === 5 ? -12 : 0;
    parts.push(poly([iso(step, 24 + dx, 15, -12), iso(step, 34 + dx, 15, -12), iso(step, 34 + dx, 15, 12), iso(step, 24 + dx, 15, 12)], ink(5), outer(5), step === 5 ? ACCENT : METAL));
    parts.push(line(iso(step, 29 + dx, 18, -12), iso(step, 40, 18, -16), ink(5), 1.5));
    parts.push(line(iso(step, 29 + dx, 18, 12), iso(step, 40, 18, 16), ink(5), 1.5));
    if (step === 5) parts.push(arrow(step, [6, 16, 0], [22, 16, 0]));
  }
  if (step >= 6) {
    const dy = step === 6 ? 14 : 0;
    parts.push(ring(step, 32, 20 + dy, 0, 4.6, ink(6), outer(6), step === 6 ? ACCENT : METAL));
    parts.push(line(iso(step, 32, 20 + dy, 0), iso(step, 32, 34 + dy, 0), ink(6), 1.5));
    parts.push(ring(step, 32, 36 + dy, 0, 5.4, ink(6), outer(6), step === 6 ? ACCENT : METAL));
    if (step === 6) parts.push(arrow(step, [32, 52, 0], [32, 38, 0]));
  }
  return `<svg class="iso-frame" viewBox="0 0 300 210" aria-hidden="true" style="background:${PAPER}">${parts.join('')}</svg>`;
}
