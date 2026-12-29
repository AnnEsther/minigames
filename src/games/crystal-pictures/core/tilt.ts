export interface Pull { x: number; y: number }

export interface ScreenPull extends Pull {
  /** How far the top of the screen is raised: 0 lying flat, 1 standing upright. */
  raised: number;
}

/**
 * Which way things slide on a screen lying at an angle, from -1 to 1: x to the right, y down the screen.
 * `beta` and `gamma` are the device's own tilt in degrees; `turned` is how far the screen contents are rotated.
 */
export function pullOnScreen(beta: number, gamma: number, turned = 0): ScreenPull {
  const rad = Math.PI / 180;
  const x = Math.cos(beta * rad) * Math.sin(gamma * rad);
  const y = Math.sin(beta * rad);
  const cos = Math.cos(turned * rad), sin = Math.sin(turned * rad);
  const down = y * cos - x * sin;
  return { x: x * cos + y * sin, y: down, raised: Math.atan2(down, Math.cos(beta * rad) * Math.cos(gamma * rad)) / (Math.PI / 2) };
}

const clamp = (v: number): number => Math.max(-1, Math.min(1, v));

/**
 * Turns the pull on the screen into how the tray leans. People hold a phone tipped up, where turning it
 * sideways changes little, so the lean is stronger than in real life. Up and down count from the way the
 * phone has been held for the last few seconds.
 */
export class TrayLean {
  private level: number | null = null;
  private last = 0;

  /** `time` in milliseconds. */
  update(pull: ScreenPull, time: number): Pull {
    this.level ??= pull.raised;
    this.level += (pull.raised - this.level) * (1 - Math.exp(-Math.min(1000, Math.max(0, time - this.last)) / 6000));
    this.last = time;
    return { x: clamp(pull.x * 3), y: clamp((pull.raised - this.level) * 3.2) };
  }
}
