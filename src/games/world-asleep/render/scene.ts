import type { Mood } from '../core/hush';
import type { Mix } from '../audio/layers';
import type { Ctx } from './paint';

export interface View {
  /** Size in CSS pixels, and canvas pixels for each. */
  width: number;
  height: number;
  ratio: number;
}

/** One place in the world. It draws itself and answers touches; the pace of the evening comes from outside. */
export interface Scene {
  resize(view: View): void;
  /** `dt`: seconds since the last frame. `slow`: the same, stretched as the world winds down (0 with less motion). */
  draw(c: Ctx, dt: number, slow: number, mood: Mood): void;
  tap(x: number, y: number): void;
  /** The view is dragged sideways by this many pixels. */
  drag?(dx: number): void;
  /** Does the next small thing without aiming, for keyboards and screen readers. Returns what happened. */
  next?(): string;
  mix(mood: Mood): Mix;
}
