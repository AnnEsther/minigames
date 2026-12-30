import { createRng } from './rng';

export interface WoodStyle {
  planks: number;
  /** Hue, saturation and lightness of the middle tone. */
  tone: [number, number, number];
  seed: number;
}

export const PALE_WOOD: WoodStyle = { planks: 4, tone: [34, 48, 73], seed: 3 };
export const TABLE_WOOD: WoodStyle = { planks: 7, tone: [32, 42, 66], seed: 8 };
export const DARK_WOOD: WoodStyle = { planks: 3, tone: [27, 40, 40], seed: 5 };
/** The same planks by night, dark enough for light writing. */
const PALE_WOOD_NIGHT: WoodStyle = { ...PALE_WOOD, tone: [27, 26, 23] };
const DARK_WOOD_NIGHT: WoodStyle = { ...DARK_WOOD, tone: [25, 30, 15] };

/** Paints horizontal wooden planks. The menus and the 3D boards use the same painting. */
export function drawWood(size: number, { planks, tone: [h, s, l], seed }: WoodStyle): HTMLCanvasElement {
  const random = createRng(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const height = size / planks;
  const unit = size / 512;
  for (let p = 0; p < planks; p++) {
    const top = p * height;
    c.save();
    c.beginPath();
    c.rect(0, top, size, height);
    c.clip();
    c.fillStyle = `hsl(${h} ${s}% ${l + (random() - 0.5) * 6}%)`;
    c.fillRect(0, top, size, height);
    // Whole waves only, so the grain meets itself where the picture repeats.
    const waves = 1 + Math.floor(random() * 2);
    const shift = random() * 7;
    for (let y = -height * 0.2; y < height * 1.2; y += (2.5 + random() * 7) * unit) {
      c.beginPath();
      for (let x = 0; x <= size; x += size / 32) {
        c.lineTo(x, top + y + Math.sin((x / size) * Math.PI * 2 * waves + shift + y * 0.01) * height * 0.07);
      }
      c.strokeStyle = `hsl(${h - 6} ${s}% ${l - 22}% / ${0.08 + random() * 0.24})`;
      c.lineWidth = (0.6 + random() * 1.5) * unit;
      c.stroke();
    }
    c.fillStyle = `hsl(${h - 6} ${s}% ${l - 32}% / .8)`;
    c.fillRect(0, top, size, 2 * unit);
    c.fillStyle = `hsl(${h} ${s}% ${Math.min(96, l + 14)}% / .6)`;
    c.fillRect(0, top + 2 * unit, size, 1.5 * unit);
    c.restore();
  }
  return canvas;
}

/** Makes the wood available to stylesheets as --pale-wood and --dark-wood. */
export function installWood(dark: boolean): void {
  const style = document.documentElement.style;
  style.setProperty('--pale-wood', `url(${drawWood(512, dark ? PALE_WOOD_NIGHT : PALE_WOOD).toDataURL()})`);
  style.setProperty('--dark-wood', `url(${drawWood(512, dark ? DARK_WOOD_NIGHT : DARK_WOOD).toDataURL()})`);
}
