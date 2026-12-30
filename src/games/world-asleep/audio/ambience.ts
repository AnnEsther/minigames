import { createRng } from '../../../shared/rng';
import type { Comfort } from '../core/comfort';
import { renderBed, toWav } from './bed';
import { Layer, SILENT, type Mix, type Sound } from './layers';

/** Low, open notes with no tune between them. */
const NOTES = [110, 146.83, 164.81, 220, 246.94, 293.66];

/**
 * All sound in the world. While the player is looking it is built live, in layers. Once only sound is left, or the phone
 * is locked, a single plain audio file takes over, because phones often silence live sound then.
 */
export class Ambience {
  private readonly ctx = new AudioContext();
  private readonly nature = this.ctx.createGain();
  private readonly music = this.ctx.createGain();
  private readonly out = this.ctx.createGain();
  private readonly layers = new Map<Sound | 'pink' | 'brown', Layer>();
  private readonly player = new Audio();
  private readonly random = createRng(Date.now());
  private readonly timers: number[] = [];
  private mix: Mix = SILENT;
  private richness = 1;
  private bedFor = '';
  private bedUrl = '';
  private nextNote = 0;
  private fading = 0;
  private wantsPlayer = false;
  private closed = false;
  /** Playback has ended for the night, or was paused from the lock screen. */
  silent = false;

  /** Create it from a tap; browsers allow sound only then. */
  constructor(private comfort: Comfort) {
    const soft = this.ctx.createDynamicsCompressor();
    this.nature.connect(this.out);
    this.music.connect(this.out);
    this.out.connect(soft).connect(this.ctx.destination);
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 2.5);
    this.setComfort(comfort);
    void this.ctx.resume();
    // Playing a moment of silence now lets the file be started later without another tap.
    this.player.loop = true;
    this.player.src = URL.createObjectURL(new Blob([toWav(new Float32Array(2000), new Float32Array(2000), 8000)], { type: 'audio/wav' }));
    void this.player.play().then(() => this.wantsPlayer || this.player.pause()).catch(() => undefined);
    this.timers.push(window.setInterval(() => this.drift(), 5000), window.setInterval(() => this.crackle(), 420));
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'The World Falls Asleep', artist: 'Game Box' });
      navigator.mediaSession.setActionHandler('pause', () => this.setSilent(true));
      navigator.mediaSession.setActionHandler('play', () => this.setSilent(false));
    }
  }

  setComfort(comfort: Comfort): void {
    this.comfort = comfort;
    const now = this.ctx.currentTime;
    this.nature.gain.setTargetAtTime(comfort.nature, now, 0.3);
    this.music.gain.setTargetAtTime(comfort.music, now, 0.3);
    for (const kind of ['pink', 'brown'] as const) if (comfort.noise === kind || this.layers.has(kind)) this.layer(kind).set(comfort.noise === kind ? 0.8 : 0, 3);
    if (this.wantsPlayer) void this.toFile();
  }

  /** What the place sounds like. `richness` runs from 1 (every layer) to 0 (only the deepest). */
  setMix(mix: Mix, richness: number, seconds = 8): void {
    this.richness = richness;
    for (const sound of Object.keys(mix) as Sound[]) {
      if (Math.abs(mix[sound] - this.mix[sound]) > 0.01) this.layer(sound).set(mix[sound], seconds);
    }
    this.mix = mix;
  }

  /** A breath of air, as when a small flame goes out. */
  puff(): void {
    if (this.wantsPlayer || this.silent) return;
    const at = this.ctx.currentTime;
    const length = 0.7;
    const buffer = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * length), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length) ** 2;
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, at);
    filter.frequency.linearRampToValueAtTime(180, at + length);
    gain.gain.value = 0.16;
    source.connect(filter).connect(gain).connect(this.nature);
    source.start();
  }

  /** Hands over to the plain file, or back to the live layers. */
  async useFile(on: boolean): Promise<void> {
    if (on === this.wantsPlayer) return;
    this.wantsPlayer = on;
    if (on) return this.toFile();
    this.player.pause();
    if (this.silent) return;
    await this.ctx.resume();
    this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 1);
  }

  /** Gets the file ready before it is needed, as a locked phone may not have time to make it. Leaves one that is playing alone. */
  async prepare(): Promise<void> {
    if (!this.wantsPlayer) await this.makeFile();
  }

  private async makeFile(): Promise<void> {
    // Only the soft, steady sounds are left by then.
    const mix: Mix = { ...this.mix, leaves: 0, fire: 0, water: Math.max(this.mix.water, 0.35), wind: this.mix.wind * 0.6, rain: this.mix.rain * 0.7 };
    const { noise, nature } = this.comfort;
    const wanted = JSON.stringify([mix, noise, nature]);
    if (wanted === this.bedFor || this.closed) return;
    const url = URL.createObjectURL(await renderBed(mix, noise, nature));
    // Something else may have been made, or begun to play, while this one was being drawn up.
    if (this.closed || this.bedFor === wanted) return URL.revokeObjectURL(url);
    const playing = !this.player.paused;
    if (this.bedUrl) URL.revokeObjectURL(this.bedUrl);
    this.bedFor = wanted;
    this.bedUrl = url;
    this.player.src = url;
    if (playing && !this.silent) await this.player.play();
  }

  /** Lets everything fade over about a minute, then stops. */
  fadeAway(seconds = 60): void {
    if (this.fading || this.silent) return;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, seconds / 4);
    const began = performance.now();
    this.fading = window.setInterval(() => {
      const left = 1 - (performance.now() - began) / (seconds * 1000);
      this.player.volume = Math.max(0, left);
      if (left <= 0) this.setSilent(true);
    }, 500);
  }

  /** Someone is still here after all, so a fade that had begun is taken back. */
  stay(): void {
    if (!this.fading) return;
    clearInterval(this.fading);
    this.fading = 0;
    const from = this.player.volume, began = performance.now();
    const rise = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - began) / 3000);
      this.player.volume = from + (1 - from) * t;
      if (t === 1 || this.fading || this.closed) clearInterval(rise);
    }, 100);
    if (!this.wantsPlayer) this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 1.5);
  }

  setSilent(silent: boolean): void {
    clearInterval(this.fading);
    this.fading = 0;
    this.silent = silent;
    this.player.volume = 1;
    if (silent) {
      this.player.pause();
      void this.ctx.suspend();
      return;
    }
    if (this.wantsPlayer) void this.toFile();
    else {
      void this.ctx.resume();
      this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 2);
    }
  }

  close(): void {
    this.closed = true;
    this.timers.forEach(clearInterval);
    clearInterval(this.fading);
    this.player.pause();
    if (this.bedUrl) URL.revokeObjectURL(this.bedUrl);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
      for (const action of ['play', 'pause'] as const) navigator.mediaSession.setActionHandler(action, null);
    }
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, 0.25);
    setTimeout(() => void this.ctx.close(), 1200);
  }

  private async toFile(): Promise<void> {
    try {
      await this.makeFile();
      if (this.silent || !this.wantsPlayer || this.closed) return;
      await this.player.play();
      this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 1.5);
      setTimeout(() => this.wantsPlayer && !this.closed && void this.ctx.suspend(), 6000);
    } catch {
      // The browser refused, so the live sound simply carries on.
    }
  }

  private layer(sound: Sound | 'pink' | 'brown'): Layer {
    let layer = this.layers.get(sound);
    if (!layer) this.layers.set(sound, layer = new Layer(this.ctx, sound, this.nature));
    return layer;
  }

  private drift(): void {
    if (this.ctx.state !== 'running') return;
    for (const layer of this.layers.values()) layer.breathe(this.random);
    if (this.ctx.currentTime < this.nextNote || this.richness < 0.15) return;
    this.nextNote = this.ctx.currentTime + 7 + this.random() * 9 + (1 - this.richness) * 22;
    this.note(NOTES[Math.floor(this.random() * NOTES.length * (0.4 + this.richness * 0.6))]!);
  }

  /** A slow swell, more like a held breath of a cello than a played note. */
  private note(frequency: number): void {
    const at = this.ctx.currentTime;
    const gain = this.ctx.createGain(), filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.09, at + 5);
    gain.gain.setTargetAtTime(0, at + 6, 2.6);
    for (const [shift, type] of [[0.998, 'triangle'], [1.003, 'sine'], [1.5, 'sine']] as const) {
      const voice = this.ctx.createOscillator();
      voice.type = type;
      voice.frequency.value = frequency * shift;
      voice.connect(filter);
      voice.start(at);
      voice.stop(at + 20);
    }
    filter.connect(gain).connect(this.music);
  }

  private crackle(): void {
    if (this.mix.fire < 0.05 || this.ctx.state !== 'running' || Math.random() > 0.45) return;
    const at = this.ctx.currentTime + Math.random() * 0.3;
    const buffer = this.ctx.createBuffer(1, 500, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < 500; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / 500) ** 3;
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 900 + Math.random() * 1400;
    gain.gain.value = this.mix.fire * 0.1 * Math.random();
    source.connect(filter).connect(gain).connect(this.nature);
    source.start(at);
  }
}
