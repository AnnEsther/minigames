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
};
