const SUMI = '#171717';
const RUSSET = '#B0723C';
const PAPER = '#FCFBF7';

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
    title: 'Slide in the rack and links',
    parts: [
      { id: 'rack', label: 'Rack' },
      { id: 'links', label: 'Links' },
    ],
    cue: 'The rack must slide straight before the links can swing the knuckles.',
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
      <p class="manual-step-num" id="manual-step-num">01 / 06</p>
      <h2 id="manual-title">Lay the chassis plate</h2>
      <div class="parts-needed" id="manual-parts"></div>
      <div id="manual-diagram"></div>
      <p class="manual-cue" id="manual-cue"></p>
      <footer class="manual-foot">
        <button type="button" id="manual-prev">← Prev</button>
        <div class="progress-dots" id="manual-dots"></div>
        <button type="button" id="manual-next">Next →</button>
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
  const dots = root.querySelector('#manual-dots');
  if (num) num.textContent = `${String(step.n).padStart(2, '0')} / 06`;
  if (title) title.textContent = step.title;
  if (cue) cue.textContent = step.cue;
  if (parts) {
    parts.innerHTML = step.parts
      .map((part) => `<button type="button" data-dock="${part.id}">${part.label}</button>`)
      .join('');
  }
  if (diagram) diagram.innerHTML = drawing(step.n);
  if (dots) {
    dots.innerHTML = MANUAL_STEPS.map((item) => `<i data-on="${item.n === step.n}"></i>`).join('');
  }
}

export function manualStepFromInstalled(installed: readonly string[]): number {
  const have = new Set(installed);
  for (const step of MANUAL_STEPS) {
    if (step.add.some((id) => !have.has(id))) return step.n - 1;
  }
  return MANUAL_STEPS.length - 1;
}

type Pt = { x: number; y: number };

function iso(x: number, y: number, z: number): Pt {
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  return { x: 168 + (x - z) * c * 1.15, y: 128 - y * 1.15 + (x + z) * s * 1.15 };
}

function poly(points: Pt[], stroke: string, width: number): string {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" />`;
}

function line(a: Pt, b: Pt, stroke: string, width: number, dash = ''): string {
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
}

function ring(cx: number, cy: number, cz: number, r: number, stroke: string, width: number): string {
  const pts: Pt[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = (i / 20) * Math.PI * 2;
    pts.push(iso(cx, cy + Math.sin(t) * r, cz + Math.cos(t) * r));
  }
  return poly(pts, stroke, width);
}

function wheel(x: number, z: number, stroke: string, width: number): string {
  const outer: Pt[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = (i / 24) * Math.PI * 2;
    outer.push(iso(x, 16 + Math.sin(t) * 16, z + Math.cos(t) * 16));
  }
  return `${poly(outer, stroke, width)}${ring(x, 16, z, 4.2, stroke, 0.9)}`;
}

function drawing(step: number): string {
  const ink = (n: number) => (step === n ? RUSSET : SUMI);
  const outer = (n: number) => (step === n ? 1.75 : 1.5);
  const parts: string[] = [];
  if (step >= 1) {
    const deck = [iso(-52, 8, -20), iso(52, 8, -20), iso(52, 8, 20), iso(-52, 8, 20)];
    const top = [iso(-52, 12, -20), iso(52, 12, -20), iso(52, 12, 20), iso(-52, 12, 20)];
    parts.push(poly(deck, ink(1), outer(1)));
    parts.push(poly(top, ink(1), 0.9));
    parts.push(ring(-40, 16, -16, 5.2, ink(1), 0.9));
    parts.push(ring(-40, 16, 16, 5.2, ink(1), 0.9));
  }
  if (step >= 2) {
    const z0 = step === 2 ? -34 : -28;
    parts.push(line(iso(-40, 16, z0), iso(-40, 16, 28), ink(2), outer(2)));
    parts.push(wheel(-40, step === 2 ? -36 : -30, ink(2), outer(2)));
    parts.push(wheel(-40, step === 2 ? 36 : 30, ink(2), outer(2)));
    if (step === 2) parts.push(line(iso(-40, 16, -48), iso(-40, 16, -36), RUSSET, 1.5, '3 2'));
  }
  if (step >= 3) {
    const dy = step === 3 ? 10 : 0;
    parts.push(line(iso(36, 12 + dy, -16), iso(36, 26 + dy, -16), ink(3), outer(3)));
    parts.push(line(iso(36, 12 + dy, 16), iso(36, 26 + dy, 16), ink(3), outer(3)));
    parts.push(poly([iso(32, 14 + dy, -18), iso(40, 14 + dy, -18), iso(40, 20 + dy, -14), iso(32, 20 + dy, -14)], ink(3), outer(3)));
    parts.push(poly([iso(32, 14 + dy, 14), iso(40, 14 + dy, 14), iso(40, 20 + dy, 18), iso(32, 20 + dy, 18)], ink(3), outer(3)));
    if (step === 3) parts.push(line(iso(36, 34, -16), iso(36, 24, -16), RUSSET, 1.5, '3 2'));
  }
  if (step >= 4) {
    const dz = step === 4 ? 8 : 0;
    parts.push(wheel(36, -30 - dz, ink(4), outer(4)));
    parts.push(wheel(36, 30 + dz, ink(4), outer(4)));
    if (step === 4) parts.push(line(iso(36, 16, -46), iso(36, 16, -34), RUSSET, 1.5, '3 2'));
  }
  if (step >= 5) {
    const dx = step === 5 ? -10 : 0;
    parts.push(poly([iso(24 + dx, 15, -12), iso(34 + dx, 15, -12), iso(34 + dx, 15, 12), iso(24 + dx, 15, 12)], ink(5), outer(5)));
    parts.push(line(iso(29 + dx, 18, -12), iso(40, 18, -16), ink(5), 0.9));
    parts.push(line(iso(29 + dx, 18, 12), iso(40, 18, 16), ink(5), 0.9));
    if (step === 5) parts.push(line(iso(8, 16, 0), iso(22, 16, 0), RUSSET, 1.5, '3 2'));
  }
  if (step >= 6) {
    const dy = step === 6 ? 12 : 0;
    parts.push(ring(32, 20 + dy, 0, 4.2, ink(6), outer(6)));
    parts.push(line(iso(32, 20 + dy, 0), iso(32, 32 + dy, 0), ink(6), 0.9));
    if (step === 6) parts.push(line(iso(32, 46, 0), iso(32, 36, 0), RUSSET, 1.5, '3 2'));
  }
  return `<svg class="iso-frame" viewBox="0 0 336 220" aria-hidden="true" style="background:${PAPER}">${parts.join('')}</svg>`;
}
