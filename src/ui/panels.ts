import type { MotionState } from '../framework/types';
import { wheelRotationPer100mm } from '../engine/motion';
import type { LabState } from '../state/url';

export function renderReadouts(state: MotionState, lab: LabState): void {
  const host = document.querySelector('#readouts');
  if (!host) return;
  const r = state.readouts;
  const rows: Array<[string, string, string]> = [
    ['Turn radius', formatMm(r.turnRadiusMm), 'Rear-axle path. Longer wheelbase or less steer widens it.'],
    ['Inner wheel', `${r.innerSteerDeg.toFixed(1)}°`, 'Inside wheel yaws more in a true Ackermann turn.'],
    ['Outer wheel', `${r.outerSteerDeg.toFixed(1)}°`, 'Outside wheel follows the larger circle.'],
    ['Ackermann error', `${r.ackermannErrorDeg.toFixed(1)}°`, 'More than 3° means the inner tyre scrubs.'],
    ['Wheel turn / 100 mm', `${wheelRotationPer100mm(lab.p).toFixed(1)}°`, 'Bigger wheels turn fewer degrees for the same road.'],
    ['Ground clearance', `${r.groundClearanceMm.toFixed(1)} mm`, 'Height of the chassis underside above the bench.'],
  ];
  host.innerHTML = rows
    .map(
      ([label, value, hint]) => `
      <div class="readout">
        <dt>${label}</dt>
        <dd>${value}</dd>
        <p>${hint}</p>
      </div>`,
    )
    .join('');
}

function formatMm(value: number): string {
  if (!Number.isFinite(value)) return 'straight';
  return `${value.toFixed(1)} mm`;
}
