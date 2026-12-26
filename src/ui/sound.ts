/** Every sound is made here, so there are no audio files. It starts with the first tap, as browsers require. */

let context: AudioContext | null = null;
let out: GainNode | null = null;
let hiss: AudioBuffer | null = null;
let motor: { note: OscillatorNode; level: GainNode } | null = null;

/** Call it from a tap or a key press. Safari only lets sound start there. */
export function wakeSound(): void {
  if (context) {
    if (context.state !== 'running') context.resume().catch(() => {});
    return;
  }
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  context = new Context({ latencyHint: 'interactive' });
  context.resume().catch(() => {});
  out = context.createGain();
  out.gain.value = 0.45;
  out.connect(context.createDynamicsCompressor()).connect(context.destination);
  hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const note = context.createOscillator();
  const level = context.createGain();
  note.type = 'triangle';
  level.gain.value = 0;
  note.connect(level).connect(out);
  note.start();
  motor = { note, level };
}

/** Coming back to the page brings the sound back, but never starts it. */
export function wakeSoundIfUsed(): void {
  if (context) wakeSound();
}

export function restSound(): void {
  if (context?.state === 'running') context.suspend().catch(() => {});
}

function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine', wait = 0): void {
  if (!context || !out) return;
  const t = context.currentTime + wait;
  const note = context.createOscillator();
  const level = context.createGain();
  note.type = type;
  note.frequency.setValueAtTime(from, t);
  note.frequency.exponentialRampToValueAtTime(to, t + seconds);
  level.gain.setValueAtTime(0.0001, t);
  level.gain.exponentialRampToValueAtTime(volume, t + 0.006);
  level.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  note.connect(level).connect(out);
  note.start(t);
  note.stop(t + seconds + 0.02);
}

function crackle(seconds: number, volume: number, pitch: number, wait = 0): void {
  if (!context || !out || !hiss) return;
  const t = context.currentTime + wait;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const level = context.createGain();
  source.buffer = hiss;
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(pitch, t);
  filter.frequency.exponentialRampToValueAtTime(pitch * 0.2, t + seconds);
  level.gain.setValueAtTime(volume, t);
  level.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  source.connect(filter).connect(level).connect(out);
  source.start(t);
  source.stop(t + seconds);
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33];
const step = (n: number, base: number) => base * 2 ** (SCALE[Math.min(n, SCALE.length - 1)]! / 12);

export const sound = {
  /** A part lands: a wooden knock, with a note that climbs as the car grows. */
  land(built: number, wait: number): void {
    tone(170, 70, 0.11, 0.7, 'sine', wait);
    crackle(0.05, 0.25, 2600, wait);
    tone(step(built, 262), step(built, 262), 0.28, 0.2, 'triangle', wait);
  },
  /** The car shakes a wrong part off. */
  wrong(): void {
    tone(210, 130, 0.12, 0.35, 'sine', 0.26);
    tone(190, 480, 0.2, 0.3, 'triangle', 0.76);
  },
  driveOff(): void {
    [0, 4, 7, 12].forEach((note, i) => tone(392 * 2 ** (note / 12), 392 * 2 ** (note / 12), 0.22, 0.16, 'triangle', 0.08 * i));
  },
  /** An egg goes flying. Each one is a step higher. */
  egg(count: number): void {
    tone(320, 900, 0.09, 0.32);
    // Climbs through each ten, then starts again.
    const note = step((count - 1) % 10, 392);
    tone(note, note, 0.24, 0.24, 'triangle', 0.03);
  },
  /** The road ahead breaks away. */
  crumble(): void {
    crackle(0.3, 0.4, 900);
    crackle(0.22, 0.35, 1500, 0.14);
    tone(90, 48, 0.4, 0.45, 'sine', 0.1);
  },
  /** The giant egg whistles down and lands. */
  giant(): void {
    tone(1400, 300, 0.48, 0.18, 'sine');
    tone(110, 38, 0.45, 0.95, 'sine', 0.5);
    crackle(0.2, 0.5, 700, 0.5);
  },
  crash(): void {
    tone(150, 45, 0.3, 0.95);
    crackle(0.18, 0.7, 3200);
    crackle(0.12, 0.5, 4200, 0.42);
    crackle(0.55, 0.9, 2600, 0.85);
    tone(130, 60, 0.3, 0.5, 'sine', 0.85);
    // The shell cap lands on his head.
    tone(520, 300, 0.09, 0.28, 'triangle', 1.25);
  },
  /** Two flat notes, for a face like that. */
  punchline(): void {
    tone(233, 228, 0.2, 0.3, 'triangle');
    tone(175, 165, 0.45, 0.32, 'triangle', 0.24);
  },
  fall(): void {
    tone(1050, 260, 1.25, 0.12, 'sine', 0.35);
  },
  /** `share` of top speed, or 0 when the car stands still. */
  drive(share: number): void {
    if (!context || !motor) return;
    motor.level.gain.setTargetAtTime(share > 0.02 ? 0.02 + share * 0.03 : 0, context.currentTime, 0.08);
    motor.note.frequency.setTargetAtTime(70 + share * 190, context.currentTime, 0.08);
  },
};
