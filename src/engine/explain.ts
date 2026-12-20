import { partLabel, type InstanceId } from './build-flow';

const PURPOSE: Record<InstanceId, string> = {
  chassis: 'flat deck with axle journals, kingpin bosses, a vertical pinion boss, and a captive rack guide.',
  'rear-axle': 'fixed shaft in the rear journals; each rear wheel spins on it independently.',
  'wheel-rl': 'grooved wheel — circumferential groove seats a rubber band for desk grip; spins independently on turns.',
  'wheel-rr': 'grooved wheel — circumferential groove seats a rubber band for desk grip; spins independently on turns.',
  'wheel-fl': 'grooved front wheel — the knuckle aims it, and the groove holds a rubber band for desk grip.',
  'wheel-fr': 'grooved front wheel — the knuckle aims it, and the groove holds a rubber band for desk grip.',
  'knuckle-l': 'pivots on the left kingpin and carries the stub axle plus the steering-arm pin.',
  'knuckle-r': 'pivots on the right kingpin and carries the stub axle plus the steering-arm pin.',
  'kingpin-l': 'vertical pivot pin; the left knuckle turns around it.',
  'kingpin-r': 'vertical pivot pin; the right knuckle turns around it.',
  rack: 'slides straight left and right in the chassis channel; its end pins drive the two links.',
  'link-l': 'pivots at both ends so the straight-sliding rack can swing the curved knuckle arc without binding.',
  'link-r': 'pivots at both ends so the straight-sliding rack can swing the curved knuckle arc without binding.',
  'steer-pinion': 'vertical knob and pinion; turning it walks the rack at a true 90° mesh.',
  'clip-1': 'press-fit end cap that seats flush on the left rear hub.',
  'clip-2': 'press-fit end cap that seats flush on the right rear hub.',
  'clip-3': 'press-fit end cap that seats flush on the left front hub.',
  'clip-4': 'press-fit end cap that seats flush on the right front hub.',
  'clip-5': 'press-fit end cap that seats flush on the left kingpin.',
  'clip-6': 'press-fit end cap that seats flush on the right kingpin.',
};

export function partReadout(id: InstanceId): string {
  return `${partLabel(id)} — ${PURPOSE[id]}`;
}
