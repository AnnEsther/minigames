import { settings } from './settings';

let audio: AudioContext | null = null;
let lastBite = 0;

function tone(frequency: number, delay: number, length: number, volume: number, type: OscillatorType = 'sine', slideTo = frequency): void {
  if (!settings.value.sound) return;
  // Created on first use, which is always after a tap, as browsers require.
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

/** A short burst of filtered noise: a click, a rattle or a rustle. */
function noise(frequency: number, delay: number, length: number, volume: number): void {
  if (!settings.value.sound) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
  const start = audio.currentTime + delay;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 2;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(start);
}

/** Small synthesized sounds, so there are no audio files to download or license. */
export const sound = {
  send: () => tone(260, 0, 0.12, 0.16, 'triangle', 420),
  bite() {
    const now = performance.now();
    if (now - lastBite < 45) return;
    lastBite = now;
    tone(900 + Math.random() * 500, 0, 0.045, 0.035, 'square', 500);
  },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, 0.13, 'triangle')),
  lose: () => [330, 277, 220].forEach((f, i) => tone(f, i * 0.16, 0.3, 0.12, 'triangle')),
  pick: () => noise(5200, 0, 0.03, 0.35),
  press() {
    noise(2600, 0, 0.035, 0.5);
    tone(190, 0, 0.05, 0.08, 'sine', 120);
  },
  rattle(count: number) {
    for (let i = 0; i < Math.min(26, count); i++) noise(3500 + Math.random() * 4000, Math.random() * 0.45, 0.025, 0.22);
  },
  wax: () => noise(500, 0, 0.12, 0.5),
  place: () => {
    noise(900, 0, 0.05, 0.5);
    tone(130, 0, 0.06, 0.1, 'sine', 90);
  },
  /** Two pieces click together, with a little tune that climbs as more joins follow. */
  lock(step: number) {
    noise(3200, 0, 0.03, 0.6);
    const scale = [523, 587, 659, 784, 880];
    const note = (i: number): number => scale[i % 5]! * 2 ** (Math.floor(i / 5) % 2);
    tone(note(step), 0.03, 0.22, 0.12, 'triangle');
    tone(note(step + 2), 0.12, 0.32, 0.12, 'triangle');
  },
  peel: () => noise(1800, 0, 0.9, 0.3),
};
