import { createRng } from '../../../shared/rng';
import { Layer, type Mix, type Sound } from './layers';

const RATE = 22050;
const LENGTH = 48;
const BLEND = 4;

/** Packs sound as an ordinary audio file, 16 bits a sample. */
export function toWav(left: Float32Array, right: Float32Array, rate: number): ArrayBuffer {
  const bytes = left.length * 4;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const text = (at: number, s: string): void => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, bytes, true);
  const put = (at: number, v: number): void => view.setInt16(at, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true);
  for (let i = 0; i < left.length; i++) {
    put(44 + i * 4, left[i]!);
    put(46 + i * 4, right[i]!);
  }
  return view.buffer as ArrayBuffer;
}

/**
 * Renders the simple night-time sound as a file that loops without a seam. Phones that silence a web page when the
 * screen locks are more likely to keep playing an ordinary audio file.
 */
export async function renderBed(mix: Mix, noise: 'none' | 'pink' | 'brown', volume: number): Promise<Blob> {
  const ctx = new OfflineAudioContext(2, (LENGTH + BLEND) * RATE, RATE);
  const out = ctx.createGain();
  out.gain.value = volume;
  out.connect(ctx.destination);
  const random = createRng(8);
  for (const [sound, level] of [...Object.entries(mix), ...(noise === 'none' ? [] : [[noise, 0.8]])] as [Sound | 'pink' | 'brown', number][]) {
    if (!level) continue;
    const layer = new Layer(ctx, sound, out);
    layer.set(level, 0);
    for (let at = 0; at < LENGTH + BLEND; at += 6) layer.breathe(random, at);
  }
  const sound = await ctx.startRendering();
  const n = LENGTH * RATE, blend = BLEND * RATE;
  const loop = (channel: number): Float32Array => {
    const all = sound.getChannelData(channel);
    const out = all.slice(0, n);
    for (let i = 0; i < blend; i++) out[i] = all[i]! * Math.sqrt(i / blend) + all[n + i]! * Math.sqrt(1 - i / blend);
    return out;
  };
  return new Blob([toWav(loop(0), loop(1), RATE)], { type: 'audio/wav' });
}
