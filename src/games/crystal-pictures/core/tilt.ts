export interface Pull { x: number; y: number }

/**
 * Which way things slide on a screen lying at an angle, from -1 to 1: x to the right, y down the screen.
 * `beta` and `gamma` are the device's own tilt in degrees; `turned` is how far the screen contents are rotated.
 */
export function pullOnScreen(beta: number, gamma: number, turned = 0): Pull {
  const rad = Math.PI / 180;
  const x = Math.cos(beta * rad) * Math.sin(gamma * rad);
  const y = Math.sin(beta * rad);
  const cos = Math.cos(turned * rad), sin = Math.sin(turned * rad);
  return { x: x * cos + y * sin, y: y * cos - x * sin };
}
