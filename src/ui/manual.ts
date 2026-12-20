const SUMI = '#1F1B18';
const MUTED = '#5C5852';
const RUSSET = '#9C5B34';
const AMBER = '#D4A13E';

export function manualMarkup(): string {
  return `
    <div class="manual-sheet" id="manual-sheet" hidden>
      <header class="manual-head">
        <div>
          <p class="manual-kicker">BuildBench · Build Manual</p>
          <h2>Build #01 · How to Build a Car</h2>
        </div>
        <button type="button" id="manual-close">Fold away</button>
      </header>
      <section class="manual-inventory" id="manual-inventory">
        <p class="manual-count">What's in the box</p>
        <div class="inventory-grid">
          ${inv('1×', 'chassis', chassisIcon())}
          ${inv('1×', 'axle', axleIcon())}
          ${inv('4×', 'wheel', wheelIcon())}
          ${inv('2×', 'knuckle', knuckleIcon())}
          ${inv('2×', 'kingpin', pinIcon())}
          ${inv('1×', 'rack', rackIcon())}
          ${inv('2×', 'link', linkIcon())}
          ${inv('1×', 'pinion · Brown 113', pinionIcon())}
          ${inv('6×', 'cap', capIcon())}
        </div>
      </section>
      <section class="manual-steps" id="manual-steps">
        ${step(1, '1× chassis', drawing(1), '')}
        ${step(2, '1× axle', drawing(2), '')}
        ${step(3, '2× wheel · 2× cap', drawing(3), callout('cap', capCallout()))}
        ${step(4, '2× kingpin · 2× knuckle · 2× cap', drawing(4), '')}
        ${step(5, '2× wheel · 2× cap', drawing(5), '')}
        ${step(6, '1× rack · 2× link', drawing(6), callout('link', linkCallout()))}
        ${step(7, '1× pinion · Brown 113', drawing(7), callout('mesh', meshCallout()))}
      </section>
    </div>
  `;
}

function inv(count: string, label: string, svg: string): string {
  return `<figure class="inventory-item"><figcaption>${count} ${label}</figcaption>${svg}</figure>`;
}

function step(n: number, label: string, svg: string, extra: string): string {
  return `<article class="manual-step" data-step="${n}"><p class="step-num">${n}</p><div>${svg}<p class="manual-count">${label}</p>${extra}</div></article>`;
}

function callout(kind: string, svg: string): string {
  return `<div class="manual-callout-bubble" data-callout="${kind}">${svg}</div>`;
}

type Pt = { x: number; y: number };

function iso(x: number, y: number, z: number): Pt {
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  return { x: 168 + (x - z) * c * 1.15, y: 118 - y * 1.15 + (x + z) * s * 1.15 };
}

function poly(points: Pt[], stroke: string, width: number, fill = 'none', opacity = 1): string {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" />`;
}

function line(a: Pt, b: Pt, stroke: string, width: number, opacity = 1, dash = ''): string {
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
}

function ring(cx: number, cy: number, cz: number, r: number, stroke: string, width: number, opacity: number): string {
  const pts: Pt[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = (i / 20) * Math.PI * 2;
    pts.push(iso(cx, cy + Math.sin(t) * r, cz + Math.cos(t) * r));
  }
  return poly(pts, stroke, width, 'none', opacity);
}

function wheel(x: number, z: number, stroke: string, width: number, opacity: number, fill: string): string {
  const outer: Pt[] = [];
  const groove: Pt[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = (i / 24) * Math.PI * 2;
    outer.push(iso(x, 16 + Math.sin(t) * 16, z + Math.cos(t) * 16));
    groove.push(iso(x, 16 + Math.sin(t) * 12.5, z + Math.cos(t) * 12.5));
  }
  let spokes = '';
  for (let i = 0; i < 5; i += 1) {
    const t = (i / 5) * Math.PI * 2;
    spokes += line(iso(x, 16, z), iso(x, 16 + Math.sin(t) * 11, z + Math.cos(t) * 11), stroke, width, opacity);
  }
  return `${poly(outer, stroke, width, fill, opacity)}${poly(groove, stroke, 0.8, 'none', opacity)}${spokes}${ring(x, 16, z, 3.2, stroke, width, opacity)}`;
}

function drawing(step: number): string {
  const tone = (n: number) => {
    if (step === n) return { stroke: SUMI, width: 1.8, opacity: 1, fill: 'rgba(156,91,52,0.18)', fresh: true };
    if (step > n) return { stroke: MUTED, width: 1, opacity: 0.32, fill: 'none', fresh: false };
    return null;
  };
  const parts: string[] = [];
  const chassis = tone(1);
  if (chassis) {
    const deck = [iso(-52, 8, -20), iso(52, 8, -20), iso(52, 8, 20), iso(-52, 8, 20)];
    const top = [iso(-52, 12, -20), iso(52, 12, -20), iso(52, 12, 20), iso(-52, 12, 20)];
    parts.push(poly(deck, chassis.stroke, chassis.width, chassis.fill, chassis.opacity));
    parts.push(poly(top, chassis.stroke, chassis.width, 'none', chassis.opacity));
    parts.push(ring(-40, 16, -16, 5.2, chassis.stroke, chassis.width, chassis.opacity));
    parts.push(ring(-40, 16, 16, 5.2, chassis.stroke, chassis.width, chassis.opacity));
    parts.push(ring(28, 14, 0, 8, chassis.stroke, 1, chassis.opacity));
    parts.push(line(iso(18, 15, -12), iso(38, 15, -12), chassis.stroke, chassis.width, chassis.opacity));
    parts.push(line(iso(18, 15, 12), iso(38, 15, 12), chassis.stroke, chassis.width, chassis.opacity));
    parts.push(ring(36, 16, -16, 3.2, chassis.stroke, chassis.width, chassis.opacity));
    parts.push(ring(36, 16, 16, 3.2, chassis.stroke, chassis.width, chassis.opacity));
    parts.push(ring(32, 18, 0, 2.6, chassis.stroke, chassis.width, chassis.opacity));
  }
  const axle = tone(2);
  if (axle) {
    const z0 = axle.fresh ? -34 : -28;
    parts.push(line(iso(-40, 16, z0), iso(-40, 16, 28), axle.stroke, axle.fresh ? 2.4 : 1.4, axle.opacity));
    if (axle.fresh) parts.push(line(iso(-40, 16, -40), iso(-40, 16, -30), AMBER, 1.4, 1, '3 2'));
  }
  const rear = tone(3);
  if (rear) {
    const dz = rear.fresh ? -8 : 0;
    parts.push(wheel(-40, -30 + dz, rear.stroke, rear.width, rear.opacity, rear.fill));
    parts.push(wheel(-40, 30 - dz, rear.stroke, rear.width, rear.opacity, rear.fill));
    parts.push(ring(-40, 16, -38 + dz, 2.4, rear.stroke, rear.width, rear.opacity));
    parts.push(ring(-40, 16, 38 - dz, 2.4, rear.stroke, rear.width, rear.opacity));
    if (rear.fresh) parts.push(line(iso(-40, 16, -48), iso(-40, 16, -36), AMBER, 1.3, 1, '3 2'));
  }
  const steer = tone(4);
  if (steer) {
    const dy = steer.fresh ? 10 : 0;
    parts.push(line(iso(36, 12 + dy, -16), iso(36, 26 + dy, -16), steer.stroke, steer.width, steer.opacity));
    parts.push(line(iso(36, 12 + dy, 16), iso(36, 26 + dy, 16), steer.stroke, steer.width, steer.opacity));
    parts.push(poly([iso(32, 14 + dy, -18), iso(40, 14 + dy, -18), iso(40, 20 + dy, -14), iso(32, 20 + dy, -14)], steer.stroke, steer.width, steer.fill, steer.opacity));
    parts.push(poly([iso(32, 14 + dy, 14), iso(40, 14 + dy, 14), iso(40, 20 + dy, 18), iso(32, 20 + dy, 18)], steer.stroke, steer.width, steer.fill, steer.opacity));
    if (steer.fresh) parts.push(line(iso(36, 34, -16), iso(36, 24, -16), AMBER, 1.3, 1, '3 2'));
  }
  const front = tone(5);
  if (front) {
    const dz = front.fresh ? 8 : 0;
    parts.push(wheel(36, -30 - dz, front.stroke, front.width, front.opacity, front.fill));
    parts.push(wheel(36, 30 + dz, front.stroke, front.width, front.opacity, front.fill));
  }
  const rack = tone(6);
  if (rack) {
    const dx = rack.fresh ? -10 : 0;
    parts.push(poly([iso(24 + dx, 15, -12), iso(34 + dx, 15, -12), iso(34 + dx, 15, 12), iso(24 + dx, 15, 12)], rack.stroke, rack.width, rack.fill, rack.opacity));
    parts.push(line(iso(29 + dx, 18, -12), iso(40, 18, -16), rack.stroke, rack.width, rack.opacity));
    parts.push(line(iso(29 + dx, 18, 12), iso(40, 18, 16), rack.stroke, rack.width, rack.opacity));
    if (rack.fresh) parts.push(line(iso(8, 16, 0), iso(22, 16, 0), AMBER, 1.3, 1, '3 2'));
  }
  const pinion = tone(7);
  if (pinion) {
    const dy = pinion.fresh ? 12 : 0;
    parts.push(ring(32, 20 + dy, 0, 4.2, pinion.stroke, pinion.width, pinion.opacity));
    parts.push(line(iso(32, 20 + dy, 0), iso(32, 32 + dy, 0), pinion.stroke, pinion.width, pinion.opacity));
    parts.push(ring(32, 34 + dy, 0, 5, pinion.stroke, pinion.width, pinion.opacity));
    if (pinion.fresh) parts.push(line(iso(32, 46, 0), iso(32, 36, 0), AMBER, 1.3, 1, '3 2'));
  }
  return `<svg class="iso-frame" viewBox="0 0 320 185" aria-hidden="true">${parts.join('')}</svg>`;
}

function capCallout(): string {
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="#FBF7EE" stroke="${SUMI}" stroke-width="1.4"/>
    <circle cx="38" cy="46" r="16" fill="none" stroke="${SUMI}" stroke-width="1.6"/>
    <rect x="50" y="40" width="8" height="12" fill="${RUSSET}" stroke="${SUMI}"/>
    <text x="30" y="78" font-size="12" fill="${SUMI}">✓</text>
    <circle cx="82" cy="46" r="16" fill="none" stroke="${SUMI}" stroke-width="1.6"/>
    <rect x="98" y="40" width="8" height="12" fill="none" stroke="${SUMI}"/>
    <text x="74" y="78" font-size="12" fill="${SUMI}">✗</text>
    <line x1="18" y1="96" x2="102" y2="96" stroke="${RUSSET}" stroke-dasharray="3 2"/>
  </svg>`;
}

function linkCallout(): string {
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="#FBF7EE" stroke="${SUMI}" stroke-width="1.4"/>
    <circle cx="34" cy="48" r="7" fill="none" stroke="${SUMI}" stroke-width="1.5"/>
    <circle cx="58" cy="48" r="7" fill="none" stroke="${SUMI}" stroke-width="1.5"/>
    <line x1="41" y1="48" x2="51" y2="48" stroke="${SUMI}" stroke-width="1.6"/>
    <circle cx="46" cy="48" r="2" fill="${RUSSET}"/>
    <text x="28" y="78" font-size="12" fill="${SUMI}">✓</text>
    <line x1="74" y1="42" x2="104" y2="54" stroke="${SUMI}" stroke-width="2"/>
    <text x="78" y="78" font-size="12" fill="${SUMI}">✗</text>
  </svg>`;
}

function meshCallout(): string {
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="#FBF7EE" stroke="${SUMI}" stroke-width="1.4"/>
    <circle cx="40" cy="40" r="12" fill="none" stroke="${SUMI}" stroke-width="1.5"/>
    <path d="M28 58 h28 v6 h-28z" fill="none" stroke="${SUMI}" stroke-width="1.5"/>
    <text x="28" y="82" font-size="12" fill="${SUMI}">✓</text>
    <circle cx="86" cy="36" r="12" fill="none" stroke="${SUMI}" stroke-width="1.5" transform="rotate(28 86 36)"/>
    <path d="M72 58 h28 v6 h-28z" fill="none" stroke="${SUMI}" stroke-width="1.5"/>
    <text x="78" y="82" font-size="12" fill="${SUMI}">✗</text>
  </svg>`;
}

function chassisIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><path d="M10 18 H86 V40 H10 Z" fill="none" stroke="${SUMI}"/><circle cx="24" cy="29" r="6" fill="none" stroke="${SUMI}"/><circle cx="72" cy="29" r="6" fill="none" stroke="${SUMI}"/><path d="M40 24 H58 V34 H40 Z" fill="none" stroke="${SUMI}"/></svg>`;
}
function axleIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><line x1="8" y1="28" x2="88" y2="28" stroke="${SUMI}" stroke-width="3"/><rect x="18" y="24" width="4" height="8" fill="${SUMI}"/><rect x="74" y="24" width="4" height="8" fill="${SUMI}"/></svg>`;
}
function wheelIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><circle cx="48" cy="28" r="20" fill="none" stroke="${SUMI}" stroke-width="2"/><circle cx="48" cy="28" r="15" fill="none" stroke="${SUMI}"/><circle cx="48" cy="28" r="5" fill="none" stroke="${SUMI}"/><path d="M48 13 V23 M48 33 V43 M33 28 H43 M53 28 H63" stroke="${SUMI}"/></svg>`;
}
function knuckleIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><circle cx="34" cy="28" r="10" fill="none" stroke="${SUMI}"/><circle cx="34" cy="28" r="4" fill="none" stroke="${SUMI}"/><path d="M44 28 H78" stroke="${SUMI}" stroke-width="2"/><circle cx="78" cy="28" r="3" fill="none" stroke="${SUMI}"/></svg>`;
}
function pinIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><rect x="42" y="8" width="12" height="8" fill="none" stroke="${SUMI}"/><rect x="45" y="16" width="6" height="32" fill="none" stroke="${SUMI}"/></svg>`;
}
function rackIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><path d="M10 24 H86 V34 H10 Z" fill="none" stroke="${SUMI}"/><path d="M16 24 V18 H22 V24 M28 24 V18 H34 V24 M40 24 V18 H46 V24 M52 24 V18 H58 V24 M64 24 V18 H70 V24 M76 24 V18 H82 V24" fill="none" stroke="${SUMI}"/><circle cx="16" cy="40" r="3" fill="none" stroke="${SUMI}"/><circle cx="80" cy="40" r="3" fill="none" stroke="${SUMI}"/></svg>`;
}
function linkIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><circle cx="18" cy="28" r="8" fill="none" stroke="${SUMI}"/><circle cx="18" cy="28" r="3.5" fill="none" stroke="${SUMI}"/><circle cx="78" cy="28" r="8" fill="none" stroke="${SUMI}"/><circle cx="78" cy="28" r="3.5" fill="none" stroke="${SUMI}"/><path d="M26 28 H70" stroke="${SUMI}" stroke-width="2"/></svg>`;
}
function pinionIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><circle cx="48" cy="16" r="8" fill="none" stroke="${SUMI}"/><path d="M48 8 V4 M56 16 H60 M48 24 V28 M40 16 H36" stroke="${SUMI}"/><line x1="48" y1="24" x2="48" y2="34" stroke="${SUMI}"/><circle cx="48" cy="42" r="9" fill="none" stroke="${SUMI}"/><path d="M48 33 V36 M57 42 H54 M48 51 V48 M39 42 H42" stroke="${SUMI}"/></svg>`;
}
function capIcon(): string {
  return `<svg viewBox="0 0 96 56" aria-hidden="true"><circle cx="48" cy="28" r="12" fill="none" stroke="${SUMI}" stroke-width="2"/><circle cx="48" cy="28" r="5" fill="none" stroke="${SUMI}"/></svg>`;
}
