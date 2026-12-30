/** Where each part of the evening begins, in minutes. Nothing here is ever shown to the player. */
export interface Evening { repeating: number; easing: number; passive: number; listening: number; dark: number }
export const EVENING: Evening = { repeating: 3, easing: 6, passive: 10, listening: 15, dark: 20 };

export type Stage = 'exploring' | 'repeating' | 'easing' | 'passive' | 'listening' | 'dark';

/** How much of everything is left, from 1 (all of it) to 0. */
export interface Mood {
  stage: Stage;
  light: number;
  /** Speed of everything that moves. */
  motion: number;
  /** Share of small details, such as fireflies and stars. */
  detail: number;
  /** Richness of the sound, not its volume. */
  sound: number;
  /** Seconds between the things the world says or shows. */
  gap: number;
}

/** Under this many seconds since the last touch, someone is still enjoying themselves. */
const ACTIVE = 20;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const between = (v: number, from: number, to: number): number => Math.max(0, Math.min(1, (v - from) / (to - from)));

/**
 * The opposite of an engagement engine: it carries the world from lively to dark.
 * `depth` is how far into the evening the world is, in minutes. It moves slowly while the player is busy, faster once they
 * let go, and never takes the world away from someone still playing. Letting go is not taken to mean sleep.
 */
export class Hush {
  depth = 0;
  /** Seconds since the last touch. */
  idle = 0;

  constructor(private readonly evening: Evening = EVENING) {}

  get active(): boolean {
    return this.idle < ACTIVE;
  }

  advance(seconds: number): void {
    // After the phone has slept, one call can cover many minutes, so the time is split where the pace changes.
    let left = seconds;
    while (left > 0) {
      const end = this.idle < ACTIVE ? ACTIVE : this.idle < 60 ? 60 : Infinity;
      const step = Math.min(left, end - this.idle);
      const pace = this.idle < ACTIVE ? 0.5 : this.idle < 60 ? 1 : 1.6;
      const next = this.depth + (step * pace) / 60;
      this.depth = this.active && this.depth <= this.evening.passive ? Math.min(next, this.evening.passive) : next;
      this.idle += step;
      left -= step;
    }
  }

  touch(): void {
    this.idle = 0;
  }

  /** Straight to sound only. */
  rest(): void {
    this.depth = Math.max(this.depth, this.evening.listening);
  }

  /** The player would like to see something again. The world stays drowsy. */
  stir(): void {
    this.idle = 0;
    this.depth = Math.min(this.depth, this.evening.passive);
  }

  get mood(): Mood {
    const { repeating, easing, passive, listening, dark } = this.evening;
    const d = this.depth;
    const stage: Stage = d < repeating ? 'exploring' : d < easing ? 'repeating' : d < passive ? 'easing' : d < listening ? 'passive' : d < dark ? 'listening' : 'dark';
    // The world also settles a little whenever it is left alone, and brightens again at a touch.
    const alone = between(this.idle, 40, 300);
    const curve = (atEasing: number, atPassive: number, atListening: number): number =>
      d < easing ? mix(1, atEasing, between(d, 0, easing)) : d < passive ? mix(atEasing, atPassive, between(d, easing, passive)) : mix(atPassive, atListening, between(d, passive, listening));
    return {
      stage,
      light: curve(0.8, 0.5, 0) * mix(1, 0.6, alone),
      motion: curve(0.75, 0.4, 0.12) * mix(1, 0.6, alone),
      detail: curve(0.6, 0.2, 0) * mix(1, 0.5, alone),
      sound: curve(0.7, 0.35, 0.1) * mix(1, 0.7, alone),
      gap: mix(9, 34, between(d, 0, listening)),
    };
  }
}
