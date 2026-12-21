export interface TuneGeom {
  wheelbase: number;
  trackWidth: number;
  maxSteer: number;
  wheelRadius: number;
}

export interface LabLevers {
  rpm: number;
  wind: number;
  ballast: number;
}

export interface LabFailure {
  threshold: number;
  stress: number;
  failed: boolean;
  firstPart: string;
  firstPartId: string;
  verdict: string;
}

const PARTS = [
  { id: 'link-l', name: 'Brass tie-rod' },
  { id: 'wheel-fl', name: 'Front-left hub' },
  { id: 'steer-pinion', name: 'Steering pinion' },
  { id: 'rear-axle', name: 'Rear axle' },
] as const;

export function labStress(levers: LabLevers, tune: TuneGeom): number {
  const rpmN = levers.rpm / 12000;
  const windN = levers.wind;
  const ballastN = (levers.ballast - 1) / 29;
  const geometry =
    0.18 * ((tune.wheelbase - 70) / 50) +
    0.16 * ((tune.trackWidth - 55) / 35) -
    0.22 * ((tune.maxSteer - 15) / 25) -
    0.08 * ((tune.wheelRadius - 12) / 12);
  return rpmN * 0.46 + windN * 0.28 + ballastN * 0.26 - geometry;
}

export function labThreshold(tune: TuneGeom): number {
  const wheelbase = (tune.wheelbase - 70) / 50;
  const track = (tune.trackWidth - 55) / 35;
  const lock = (tune.maxSteer - 15) / 25;
  return 0.62 + wheelbase * 0.16 + track * 0.14 - lock * 0.12;
}

export function firstFailingPart(levers: LabLevers, tune: TuneGeom): { id: string; name: string } {
  const lock = (tune.maxSteer - 15) / 25;
  const track = (tune.trackWidth - 55) / 35;
  const scores = [
    { ...PARTS[0], score: 0.34 + lock * 0.42 + levers.wind * 0.12 },
    { ...PARTS[1], score: 0.3 + (1 - track) * 0.28 + levers.ballast / 80 },
    { ...PARTS[2], score: 0.28 + levers.rpm / 28000 + lock * 0.18 },
    { ...PARTS[3], score: 0.26 + levers.rpm / 24000 + (1 - ((tune.wheelbase - 70) / 50)) * 0.2 },
  ];
  scores.sort((a, b) => b.score - a.score);
  const winner = scores[0] ?? PARTS[0];
  return { id: winner.id, name: winner.name };
}

export function evaluateLab(levers: LabLevers, tune: TuneGeom): LabFailure {
  const stress = labStress(levers, tune);
  const threshold = labThreshold(tune);
  const failed = stress >= threshold;
  const first = firstFailingPart(levers, tune);
  const verdict = failed
    ? `${first.name} exceeded birch tolerance. Sweep floor.`
    : 'Chassis still inside birch tolerance.';
  return {
    threshold,
    stress,
    failed,
    firstPart: first.name,
    firstPartId: first.id,
    verdict,
  };
}

export function potatoesEjected(levers: LabLevers, tune: TuneGeom): number {
  const wind = levers.wind;
  const ballast = Math.max(1, Math.round(levers.ballast));
  const hold = 0.35 + ((tune.trackWidth - 55) / 35) * 0.25;
  return Math.min(ballast, Math.round(ballast * Math.max(0, wind - hold)));
}

export function peakRpm(levers: LabLevers): number {
  return Math.round(levers.rpm);
}
