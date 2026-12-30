import { createRng, type Rng } from '../../../shared/rng';

/** How loud each sound is, from 0 to 1. */
export interface Mix { rain: number; wind: number; water: number; leaves: number; fire: number }
export const SILENT: Mix = { rain: 0, wind: 0, water: 0, leaves: 0, fire: 0 };
export type Sound = keyof Mix;

/** Hiss with less and less treble: pink like rain, brown like a far-off waterfall. The end is blended into the start, so no loop is heard. */
function noise(ctx: BaseAudioContext, kind: 'pink' | 'brown', seconds: number, random: Rng): AudioBuffer {
  const length = Math.floor(seconds * ctx.sampleRate), blend = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const raw = new Float32Array(length + blend);
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = random() * 2 - 1;
      if (kind === 'brown') {
        d = (d + 0.02 * white) / 1.02;
        raw[i] = d * 3;
      } else {
        a = 0.99765 * a + white * 0.099046;
        b = 0.963 * b + white * 0.2965164;
        c = 0.57 * c + white * 1.0526913;
        raw[i] = (a + b + c + white * 0.1848) * 0.11;
      }
    }
    const out = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const t = i / blend;
      out[i] = t < 1 ? raw[i]! * Math.sqrt(t) + raw[length + i]! * Math.sqrt(1 - t) : raw[i]!;
    }
  }
  return buffer;
}

interface Recipe { kind: 'pink' | 'brown'; seconds: number; low: number; high: number; gain: number; wander: number }
/** Loops of unrelated lengths never line up the same way twice. */
const RECIPES: Record<Sound | 'pink' | 'brown', Recipe> = {
  rain: { kind: 'pink', seconds: 13, low: 900, high: 5200, gain: 0.5, wander: 0.15 },
  wind: { kind: 'pink', seconds: 17, low: 140, high: 480, gain: 0.75, wander: 0.55 },
  water: { kind: 'brown', seconds: 19, low: 90, high: 700, gain: 0.85, wander: 0.35 },
  leaves: { kind: 'pink', seconds: 11, low: 2600, high: 7000, gain: 0.22, wander: 0.8 },
  fire: { kind: 'brown', seconds: 7, low: 60, high: 260, gain: 0.7, wander: 0.4 },
  pink: { kind: 'pink', seconds: 23, low: 30, high: 7000, gain: 0.35, wander: 0 },
  brown: { kind: 'brown', seconds: 23, low: 30, high: 4000, gain: 0.6, wander: 0 },
};

/** One endless sound with its own slow swell. */
export class Layer {
  private readonly level: GainNode;
  private readonly swell: GainNode;
  private readonly source: AudioBufferSourceNode;
  private readonly wander: number;

  constructor(private readonly ctx: BaseAudioContext, sound: Sound | 'pink' | 'brown', out: AudioNode) {
    const recipe = RECIPES[sound];
    this.wander = recipe.wander;
    this.source = ctx.createBufferSource();
    this.source.buffer = noise(ctx, recipe.kind, recipe.seconds, createRng(sound.length * 77 + recipe.seconds));
    this.source.loop = true;
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = recipe.low;
    high.type = 'lowpass';
    high.frequency.value = recipe.high;
    this.swell = ctx.createGain();
    this.swell.gain.value = recipe.gain * (1 - recipe.wander / 2);
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.source.connect(low).connect(high).connect(this.swell).connect(this.level).connect(out);
    this.source.start();
    this.gain = recipe.gain;
  }

  private readonly gain: number;

  /** Glides to a loudness over about `seconds`. */
  set(level: number, seconds: number): void {
    const now = this.ctx.currentTime;
    if (!seconds) this.level.gain.setValueAtTime(level, now);
    else this.level.gain.setTargetAtTime(level, now, seconds / 3);
  }

  /** Drifts to a new strength, like wind picking up and dropping. */
  breathe(random: Rng, at = this.ctx.currentTime): void {
    this.swell.gain.setTargetAtTime(this.gain * (1 - random() * this.wander), at, 3.5);
  }

  stop(): void {
    this.source.stop();
    this.level.disconnect();
  }
}
