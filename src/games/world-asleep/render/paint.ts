import type { Rng } from '../../../shared/rng';

export type Ctx = CanvasRenderingContext2D;
export type Point = readonly [number, number];

export function canvasOf(width: number, height: number, scale: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  draw(c);
  return canvas;
}

/** A closed shape with soft, flowing sides through the middles of its corners. */
export function soft(points: readonly Point[]): Path2D {
  const path = new Path2D();
  const middle = (i: number): Point => {
    const a = points[i % points.length]!, b = points[(i + 1) % points.length]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  path.moveTo(...middle(0));
  for (let i = 1; i <= points.length; i++) path.quadraticCurveTo(...points[i % points.length]!, ...middle(i));
  path.closePath();
  return path;
}

/** A closed shape with straight sides drawn by an unsteady hand. */
export function rough(points: readonly Point[], random: Rng, shake = 1.6): Path2D {
  const path = new Path2D();
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 26));
    for (let s = 0; s < steps; s++) {
      const x = a[0] + ((b[0] - a[0]) * s) / steps + (random() - 0.5) * shake * 2, y = a[1] + ((b[1] - a[1]) * s) / steps + (random() - 0.5) * shake * 2;
      if (i || s) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
  });
  path.closePath();
  return path;
}

export const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

export function round(x: number, y: number, rx: number, ry = rx, turn = 0): Path2D {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  return path;
}

/** Where a wash of paint lies: left, top, width, height. */
type Area = readonly [number, number, number, number];

/** Fills a shape like watercolor: uneven pools of pigment, and a darker line where the paint dried. */
export function wash(c: Ctx, path: Path2D, color: string, area: Area, random: Rng, { edge = 0.32, pools = 9, strength = 0.13 } = {}): void {
  const [x, y, w, h] = area;
  c.save();
  c.fillStyle = color;
  c.fill(path);
  c.clip(path);
  for (let i = 0; i < pools; i++) {
    const px = x + random() * w, py = y + random() * h, r = (0.25 + random() * 0.55) * Math.min(w, h) + 0.04 * Math.max(w, h);
    const pool = c.createRadialGradient(px, py, 0, px, py, r);
    const tint = i % 2 ? '214,190,170' : '8,10,24';
    pool.addColorStop(0, `rgba(${tint},${strength * (0.5 + random() * 0.6)})`);
    pool.addColorStop(0.7, `rgba(${tint},${strength * 0.35})`);
    pool.addColorStop(1, `rgba(${tint},0)`);
    c.fillStyle = pool;
    c.fillRect(px - r, py - r, r * 2, r * 2);
  }
  // Clipping hides the outer half of the line, so it thins and thickens a little with the shape.
  c.strokeStyle = `rgba(10,11,22,${edge})`;
  c.lineWidth = 3.4;
  c.stroke(path);
  c.restore();
}

export function line(c: Ctx, points: readonly Point[], width: number, color: string): void {
  c.beginPath();
  c.moveTo(...points[0]!);
  if (points.length === 2) c.lineTo(...points[1]!);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const last = i === points.length - 2;
    c.quadraticCurveTo(...a, last ? b[0] : (a[0] + b[0]) / 2, last ? b[1] : (a[1] + b[1]) / 2);
  }
  c.lineCap = c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

/** Faint paper fibres over a finished painting. */
export function grain(c: Ctx, width: number, height: number, random: Rng, amount = 1400): void {
  for (let i = 0; i < amount; i++) {
    const x = random() * width, y = random() * height, a = random() * 7;
    line(c, [[x, y], [x + Math.cos(a) * 7, y + Math.sin(a) * 7]], 1, random() < 0.5 ? 'rgba(255,240,215,.028)' : 'rgba(0,0,12,.07)');
  }
}

const glows = new Map<string, HTMLCanvasElement>();

/** A soft round light. */
export function glow(c: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha <= 0.004) return;
  let light = glows.get(color);
  if (!light) {
    light = canvasOf(128, 128, 1, (g) => {
      const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      fade.addColorStop(0, `rgba(${color},1)`);
      fade.addColorStop(0.25, `rgba(${color},.42)`);
      fade.addColorStop(0.6, `rgba(${color},.1)`);
      fade.addColorStop(1, `rgba(${color},0)`);
      g.fillStyle = fade;
      g.fillRect(0, 0, 128, 128);
    });
    glows.set(color, light);
  }
  c.save();
  c.globalAlpha *= Math.min(1, alpha);
  c.globalCompositeOperation = 'lighter';
  c.drawImage(light, x - r, y - r, r * 2, r * 2);
  c.restore();
}

/** A soft flat cloud of one color. (Older Safari can't blur what a canvas draws, so nothing here relies on it.) */
export function haze(c: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha: number): void {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const fade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, `rgba(${color},${alpha})`);
  fade.addColorStop(0.5, `rgba(${color},${alpha * 0.55})`);
  fade.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = fade;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

export const AMBER = '236,164,84';
export const MOON = '196,200,224';
export const MOSS_LIGHT = '116,190,168';

export const smooth = (t: number): number => {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
};

/** Night sky, with a few dim stars and perhaps a moon. */
export function paintSky(c: Ctx, w: number, h: number, moon: Point | null, random: Rng): void {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0f1530');
  sky.addColorStop(0.45, '#232a4e');
  sky.addColorStop(0.75, '#474467');
  sky.addColorStop(1, '#6b5a72');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {
    const x = random() * w, y = h * (0.2 + random() * 0.6), rx = w * (0.14 + random() * 0.25);
    haze(c, x, y, rx, h * 0.07, i % 2 ? '138,127,158' : '13,18,40', 0.16);
  }
  for (let i = 0; i < 110; i++) {
    const y = random() ** 1.5 * h * 0.8;
    c.fillStyle = `rgba(216,212,228,${(0.12 + random() * 0.3) * (1 - y / h)})`;
    c.fill(round(random() * w, y, 0.7 + random() * 1.3));
  }
  if (!moon) return;
  glow(c, moon[0], moon[1], 210, MOON, 0.42);
  wash(c, round(moon[0], moon[1], 43), '#cfc9bd', [moon[0] - 43, moon[1] - 43, 86, 86], random, { edge: 0.1, strength: 0.16 });
}

/** A lumpy round patch, as of leaves or moss. */
export function clump(x: number, y: number, rx: number, ry: number, random: Rng): Path2D {
  const corners = 11;
  return soft(Array.from({ length: corners }, (_, i): Point => {
    const a = (i / corners) * Math.PI * 2, d = 0.82 + random() * 0.36;
    return [x + Math.cos(a) * rx * d, y + Math.sin(a) * ry * d];
  }));
}

/** A fir tree in silhouette, standing on `y`. */
export function pine(c: Ctx, x: number, y: number, h: number, color: string, random: Rng): void {
  const w = h * (0.2 + random() * 0.08);
  const side = (s: number): Point[] => Array.from({ length: 8 }, (_, i) => [x + s * w * (i / 7) * (i % 2 ? 1 : 0.66), y - h + (h * i) / 7 + (i % 2) * 7]);
  c.fillStyle = color;
  c.fill(soft([...side(1), ...side(-1).reverse()]));
}

/** A ridge of hills across the picture, filled down to `bottom`. */
export function ridge(c: Ctx, w: number, y: number, height: number, bottom: number, color: string, random: Rng, step = 130): void {
  const points: Point[] = [[-60, bottom], [-60, y]];
  for (let x = 0; x <= w + step; x += step) points.push([x + (random() - 0.5) * step * 0.4, y - random() * height]);
  points.push([w + 100, y], [w + 100, bottom]);
  // Square corners at the ends, or the soft curve would lift off the ground.
  wash(c, soft([...points, [w + 100, bottom + 80], [-60, bottom + 80]]), color, [0, y - height, w, bottom - y + height], random, { edge: 0.18, pools: 16, strength: 0.1 });
}
