import { createRng } from './rng';

/** A picture made of colored spots, row by row. */
export interface Grid {
  w: number;
  h: number;
  colors: { name: string; hex: string }[];
  /** Indexes into `colors`, or BLANK. */
  cells: number[];
}

export const BLANK = -1;

type Lab = [number, number, number];

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** OKLab, where equal distances look equally different. */
function toLab(red: number, green: number, blue: number): Lab {
  const r = toLinear(red / 255), g = toLinear(green / 255), b = toLinear(blue / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.round(toScreen(Math.max(0, Math.min(1, v))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

const apart = (a: Lab, b: Lab): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

const NAMES: [string, number, number, number][] = [
  ['black', 20, 20, 24], ['charcoal', 65, 65, 72], ['gray', 128, 128, 130], ['silver', 190, 192, 196], ['white', 250, 250, 248],
  ['cream', 246, 232, 200], ['beige', 214, 186, 150], ['tan', 184, 140, 98], ['brown', 122, 78, 46], ['dark brown', 70, 42, 26],
  ['red', 208, 32, 38], ['dark red', 122, 20, 30], ['coral', 240, 116, 96], ['orange', 240, 134, 36], ['gold', 214, 164, 44], ['yellow', 248, 216, 64],
  ['olive', 118, 116, 48], ['lime', 160, 206, 70], ['green', 62, 146, 66], ['dark green', 28, 74, 44], ['sage', 150, 172, 136], ['teal', 28, 128, 128],
  ['sky blue', 136, 194, 234], ['blue', 46, 104, 200], ['navy', 26, 38, 88], ['slate', 92, 110, 136], ['lavender', 180, 164, 218], ['purple', 116, 64, 160],
  ['plum', 82, 36, 78], ['pink', 244, 164, 190], ['magenta', 206, 48, 132], ['mauve', 164, 122, 140],
];

/** Averages a large RGBA image down to one color per spot. See-through spots come out with alpha 0. */
export function shrink(pixels: ArrayLike<number>, fromW: number, fromH: number, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * fromH) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * fromH) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * fromW) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * fromW) / w));
      const sum = [0, 0, 0];
      let solid = 0;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const i = (py * fromW + px) * 4;
          const alpha = pixels[i + 3]! / 255;
          for (let c = 0; c < 3; c++) sum[c]! += pixels[i + c]! * alpha;
          solid += alpha;
        }
      }
      if (solid < ((y1 - y0) * (x1 - x0)) / 2) continue;
      const at = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[at + c] = sum[c]! / solid;
      out[at + 3] = 255;
    }
  }
  return out;
}

/**
 * Sorts the spots of a small RGBA image into at most `count` colors, none more alike than `difference`.
 * The same image always gives the same result.
 */
export function pickColors(pixels: ArrayLike<number>, count: number, difference = 0.03): Pick<Grid, 'colors' | 'cells'> {
  const spots: number[] = [];
  const labs: Lab[] = [];
  for (let i = 0; i < pixels.length / 4; i++) {
    if (pixels[i * 4 + 3]! < 128) continue;
    spots.push(i);
    labs.push(toLab(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!));
  }
  const cells = new Array<number>(pixels.length / 4).fill(BLANK);
  if (!labs.length) return { colors: [], cells };

  // Start from colors far apart from each other, so small but striking areas get a color of their own.
  const random = createRng(7);
  let centers: Lab[] = [labs[Math.floor(random() * labs.length)]!];
  const gap = labs.map((p) => apart(p, centers[0]!));
  while (centers.length < count) {
    let left = random() * gap.reduce((a, b) => a + b, 0);
    if (left <= 0) break;
    let next = gap.findIndex((g) => (left -= g) < 0);
    if (next < 0) next = gap.indexOf(Math.max(...gap));
    centers.push(labs[next]!);
    labs.forEach((p, i) => (gap[i] = Math.min(gap[i]!, apart(p, labs[next]!))));
  }
  const closest = (p: Lab): number => {
    let best = 0;
    for (let c = 1; c < centers.length; c++) if (apart(p, centers[c]!) < apart(p, centers[best]!)) best = c;
    return best;
  };
  for (let round = 0; round < 14; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of labs) {
      const s = sums[closest(p)]!;
      s[0]! += p[0]; s[1]! += p[1]; s[2]! += p[2]; s[3]!++;
    }
    centers = sums.flatMap((s) => (s[3] ? [[s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!] as Lab] : []));
  }
  // Colors too alike to tell apart become one.
  centers = centers.filter((c, i) => !centers.slice(0, i).some((other) => apart(c, other) < difference ** 2));

  const chosen = labs.map(closest);
  const uses = centers.map((_, c) => chosen.filter((x) => x === c).length);
  const order = centers.map((_, c) => c).filter((c) => uses[c]).sort((a, b) => uses[b]! - uses[a]!);
  spots.forEach((spot, i) => (cells[spot] = order.indexOf(chosen[i]!)));
  const used = new Map<string, number>();
  const colors = order.map((c) => {
    const name = NAMES.reduce((a, b) => (apart(centers[c]!, toLab(b[1], b[2], b[3])) < apart(centers[c]!, toLab(a[1], a[2], a[3])) ? b : a))[0];
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    return { name: n > 1 ? `${name} ${n}` : name, hex: toHex(centers[c]!) };
  });
  return { colors, cells };
}

/**
 * Blends stray spots into their surroundings, and with them any color used fewer than `rarest` times,
 * so that a photo becomes clean areas of color.
 */
export function tidy(grid: Grid, rarest: number): Grid {
  const { w, h } = grid;
  let cells = [...grid.cells];
  const uses = (color: number): number => cells.filter((c) => c === color).length;
  /** The color most common around a spot, ignoring colors in `skip`; or its own if there is none. */
  const surrounding = (i: number, skip: ReadonlySet<number>): { color: number; same: number } => {
    const x = i % w, y = Math.floor(i / w);
    const votes = new Map<number, number>();
    let same = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const c = cells[ny * w + nx]!;
        if (c === cells[i]) same++;
        // Sides count for more than corners.
        if (c !== BLANK && !skip.has(c)) votes.set(c, (votes.get(c) ?? 0) + (dx && dy ? 1 : 2));
      }
    }
    const best = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return { color: best?.[0] ?? cells[i]!, same };
  };
  for (let pass = 0; pass < 3; pass++) {
    cells = cells.map((c, i) => {
      if (c === BLANK) return c;
      const { color, same } = surrounding(i, new Set());
      return same < 2 ? color : c;
    });
  }
  const rare = new Set(grid.colors.map((_, c) => c).filter((c) => uses(c) < rarest));
  if (rare.size < grid.colors.length) {
    for (let pass = 0; pass < w + h && cells.some((c) => rare.has(c)); pass++) {
      cells = cells.map((c, i) => (rare.has(c) ? surrounding(i, rare).color : c));
    }
  }
  const kept = grid.colors.map((_, c) => c).filter((c) => cells.includes(c));
  return { w, h, colors: kept.map((c) => grid.colors[c]!), cells: cells.map((c) => (c === BLANK ? BLANK : kept.indexOf(c))) };
}

/** Rows and columns for a picture whose longer side is `longest` spots. */
export function gridFor(width: number, height: number, longest: number): { w: number; h: number } {
  const scale = longest / Math.max(width, height);
  return { w: Math.max(6, Math.round(width * scale)), h: Math.max(6, Math.round(height * scale)) };
}
