import { EMPTY, type Picture } from '../src/games/sugar-trail/core/types';

/*
 * Source art for the built-in levels. Each picture is a stack of shapes drawn in order, later over
 * earlier. Coordinates run from -1 to 1, with y pointing down.
 */
const COLORS = {
  red: '#e23c4b', pink: '#ff9cbb', cream: '#fff6e6', green: '#4caf50', forest: '#2b6f3a', lime: '#b4dd4c',
  yellow: '#ffc933', blue: '#3f8ae0', navy: '#2f4a8e', teal: '#3cc4c0', dark: '#4a3a44', orange: '#f58a2c',
  brown: '#a5683a', purple: '#8e5bd0', gray: '#9aa5b1',
} as const;
type ColorName = keyof typeof COLORS;
type Shape = (x: number, y: number) => boolean;
type Layer = [ColorName | 'clear', ...Shape[]];

const all: Shape = () => true;
const oval = (cx: number, cy: number, rx: number, ry = rx): Shape => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const rect = (x0: number, y0: number, x1: number, y1: number): Shape => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
/** The same shape on both sides. */
const pair = (s: Shape): Shape => (x, y) => s(Math.abs(x), y);
const both = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && b(x, y);
const poly = (...p: [number, number][]): Shape => (x, y) => {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]!, [xj, yj] = p[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const frame = (from: number): Shape => (x, y) => Math.max(Math.abs(x), Math.abs(y)) > from;
const dots = (...points: [number, number][]) => (r: number): Shape => (x, y) => points.some(([a, b]) => Math.hypot(x - a, y - b) <= r);

const draw = (id: string, name: string, layers: Layer[]) => (size: number): Picture => {
  const used: ColorName[] = [];
  const cells = Array.from({ length: size * size }, (_, i) => {
    const x = (((i % size) + 0.5) / size) * 2 - 1;
    const y = ((Math.floor(i / size) + 0.5) / size) * 2 - 1;
    let color: ColorName | 'clear' = 'clear';
    for (const [c, ...shapes] of layers) if (shapes.some((s) => s(x, y))) color = c;
    if (color === 'clear') return EMPTY;
    if (!used.includes(color)) used.push(color);
    return used.indexOf(color);
  });
  return { id, name, w: size, h: size, palette: used.map((c) => COLORS[c]), cells };
};

/** The first picture is this many cubes wide, and each one after it is one wider. */
const FIRST_SIZE = 12;

/** In playing order. */
export const pictures: Picture[] = [
  draw('heart', 'Heart', [
    ['red', pair(oval(0.46, -0.35, 0.52)), poly([-0.95, -0.15], [0.95, -0.15], [0, 1])],
    ['pink', oval(-0.5, -0.4, 0.3)],
    ['cream', oval(-0.5, -0.45, 0.14)],
  ]),
  draw('apple', 'Apple', [
    ['red', pair(oval(0.36, 0.22, 0.56, 0.7))],
    ['pink', oval(-0.45, 0, 0.18, 0.25)],
    ['brown', rect(-0.1, -0.9, 0.1, -0.3)],
    ['green', oval(0.45, -0.75, 0.38, 0.2)],
  ]),
  draw('fish', 'Fish', [
    ['orange', oval(-0.15, 0, 0.75, 0.55), poly([0.35, 0], [1, -0.6], [1, 0.6])],
    ['cream', both(oval(-0.15, 0, 0.75, 0.55), rect(-0.25, -1, 0, 1)), both(oval(-0.15, 0, 0.75, 0.55), rect(0.27, -1, 0.45, 1))],
    ['yellow', poly([-0.4, -0.45], [0.2, -0.95], [0.3, -0.4])],
    ['dark', oval(-0.58, -0.12, 0.1)],
  ]),
  draw('ladybug', 'Ladybug', [
    ['dark', oval(0, -0.6, 0.45, 0.35), pair(rect(0.6, -0.15, 1, 0)), pair(rect(0.6, 0.3, 1, 0.45))],
    ['red', oval(0, 0.2, 0.75, 0.75)],
    ['dark', rect(-0.06, -0.55, 0.06, 1), pair(oval(0.4, -0.05, 0.17)), pair(oval(0.38, 0.5, 0.17))],
    ['cream', pair(oval(0.25, -0.67, 0.1))],
  ]),
  draw('ice-cream', 'Ice Cream', [
    ['brown', poly([-0.55, 0.1], [0.55, 0.1], [0, 1.02])],
    ['yellow', both(poly([-0.55, 0.1], [0.55, 0.1], [0, 1.02]), (x, y) => Math.floor((x + y + 4) * 4) % 2 === 0)],
    ['teal', oval(-0.35, -0.1, 0.42, 0.36)],
    ['cream', oval(0.35, -0.1, 0.42, 0.36)],
    ['pink', oval(0, -0.48, 0.44, 0.4)],
    ['red', oval(0.05, -0.85, 0.16)],
  ]),
  draw('flower', 'Flower', [
    ['cream', all],
    ['teal', frame(0.87)],
    ['green', rect(-0.08, 0, 0.08, 1), oval(-0.35, 0.72, 0.32, 0.15), oval(0.35, 0.6, 0.32, 0.15)],
    ['purple', ...[0, 1, 2, 3, 4, 5].map((i) => oval(0.45 * Math.cos((i * Math.PI) / 3), -0.35 + 0.42 * Math.sin((i * Math.PI) / 3), 0.27))],
    ['pink', oval(0, -0.35, 0.38)],
    ['yellow', oval(0, -0.35, 0.22)],
  ]),
  draw('rocket', 'Rocket', [
    ['navy', all],
    ['yellow', dots([-0.8, -0.75], [0.75, -0.55], [-0.75, 0.15], [0.85, 0.35], [-0.85, 0.8], [0.65, -0.9])(0.08)],
    ['orange', poly([-0.25, 0.55], [0.25, 0.55], [0, 1])],
    ['red', pair(poly([0.2, 0.1], [0.6, 0.65], [0.2, 0.6])), oval(0, -0.45, 0.33, 0.5)],
    ['cream', both(oval(0, 0, 0.34, 0.9), rect(-1, -0.5, 1, 0.58))],
    ['gray', oval(0, -0.12, 0.24)],
    ['teal', oval(0, -0.12, 0.14)],
  ]),
  draw('sailboat', 'Sailboat', [
    ['teal', all],
    ['yellow', oval(-0.65, -0.65, 0.24)],
    ['cream', oval(0.7, -0.75, 0.25, 0.1)],
    ['brown', rect(-0.06, -0.85, 0.04, 0.4)],
    ['red', poly([0.06, -0.8], [0.72, 0.28], [0.06, 0.28])],
    ['cream', poly([-0.08, -0.65], [-0.6, 0.28], [-0.08, 0.28])],
    ['blue', (x, y) => y > 0.55 + 0.05 * Math.sin(x * 10)],
    ['brown', poly([-0.75, 0.36], [0.8, 0.36], [0.55, 0.72], [-0.5, 0.72])],
    ['navy', (x, y) => y > 0.8 + 0.05 * Math.sin(x * 10 + 2)],
  ]),
  draw('mushroom', 'Mushroom', [
    ['blue', all],
    ['green', rect(-1, 0.75, 1, 1)],
    ['dark', oval(0, -0.05, 0.92, 0.82)],
    ['blue', rect(-1, 0.25, 1, 0.75)],
    ['dark', rect(-0.5, 0.2, 0.5, 0.95), rect(-0.92, 0.05, 0.92, 0.25)],
    ['yellow', rect(-0.38, 0.25, 0.38, 0.84)],
    ['red', both(oval(0, -0.05, 0.8, 0.7), rect(-1, -1, 1, 0.12))],
    ['cream', oval(-0.35, -0.3, 0.2), oval(0.35, -0.42, 0.17), oval(0.12, -0.05, 0.15)],
  ]),
  draw('cat', 'Cat', [
    ['teal', all],
    ['navy', frame(0.88)],
    ['orange', oval(0, 0.15, 0.85, 0.75), pair(poly([0.3, -0.45], [0.85, -1], [0.85, 0.1]))],
    ['pink', pair(poly([0.5, -0.5], [0.76, -0.78], [0.76, -0.2])), oval(0, 0.32, 0.12, 0.09)],
    ['brown', rect(-0.06, -0.6, 0.06, -0.2), pair(rect(0.2, -0.55, 0.3, -0.25))],
    ['cream', pair(oval(0.2, 0.52, 0.26, 0.2)), pair(oval(0.38, 0, 0.21))],
    ['pink', oval(0, 0.32, 0.13, 0.11)],
    ['dark', pair(oval(0.36, 0, 0.12, 0.17))],
  ]),
  draw('cupcake', 'Cupcake', [
    ['lime', all],
    ['forest', frame(0.88)],
    ['teal', poly([-0.68, 0.2], [0.68, 0.2], [0.45, 1.02], [-0.45, 1.02])],
    ['blue', both(poly([-0.68, 0.2], [0.68, 0.2], [0.45, 1.02], [-0.45, 1.02]), (x) => Math.floor((x + 2) * 5) % 2 === 0)],
    ['purple', oval(0, 0.12, 0.88, 0.28)],
    ['pink', oval(0, -0.15, 0.68, 0.28)],
    ['cream', oval(0, -0.42, 0.45, 0.25)],
    ['yellow', dots([-0.55, 0.1], [-0.1, 0.18], [0.45, 0.08], [-0.3, -0.15], [0.2, -0.12])(0.08)],
    ['red', oval(0, -0.75, 0.2)],
  ]),
  draw('watermelon', 'Watermelon', [
    ['yellow', all],
    ['orange', frame(0.85)],
    ['forest', both(oval(0, -0.55, 1, 1.4), rect(-1, -0.6, 1, 1))],
    ['lime', both(oval(0, -0.55, 0.86, 1.22), rect(-1, -0.6, 1, 1))],
    ['cream', both(oval(0, -0.55, 0.76, 1.08), rect(-1, -0.6, 1, 1))],
    ['red', both(oval(0, -0.55, 0.66, 0.94), rect(-1, -0.6, 1, 1))],
    ['dark', dots([-0.4, -0.35], [0, -0.35], [0.4, -0.35], [-0.2, -0.02], [0.2, -0.02])(0.09)],
  ]),
  draw('house', 'House', [
    ['blue', all],
    ['cream', oval(-0.6, -0.72, 0.3, 0.13), oval(0.68, -0.58, 0.25, 0.11)],
    ['green', rect(-1, 0.7, 1, 1)],
    ['brown', rect(0.32, -0.75, 0.5, -0.2)],
    ['red', poly([-0.85, -0.02], [0, -0.75], [0.85, -0.02])],
    ['yellow', rect(-0.65, -0.02, 0.65, 0.78)],
    ['brown', rect(-0.15, 0.3, 0.15, 0.78)],
    ['cream', pair(rect(0.28, 0.15, 0.54, 0.45))],
    ['dark', pair(rect(0.36, 0.23, 0.46, 0.38))],
  ]),
  draw('donut', 'Donut', [
    ['brown', oval(0, 0, 0.96)],
    ['yellow', oval(0, 0, 0.88)],
    ['pink', (x, y) => Math.hypot(x, y) < 0.76 + 0.05 * Math.sin(Math.atan2(y, x) * 7)],
    ['cream', dots([-0.5, -0.35], [0.1, -0.62], [0.55, 0.1], [-0.15, 0.6])(0.09)],
    ['teal', dots([0.45, -0.42], [-0.6, 0.12], [0.35, 0.5])(0.09)],
    ['purple', dots([-0.2, -0.5], [0.6, -0.15], [-0.45, 0.45], [0.1, 0.42])(0.08)],
    ['yellow', oval(0, 0, 0.32)],
    ['clear', oval(0, 0, 0.22)],
  ]),
  draw('sunset', 'Sunset', [
    ['pink', all],
    ['purple', (x, y) => y < -0.56 + 0.12 * Math.sin(x * 3.2)],
    ['orange', oval(0, -0.03, 0.56)],
    ['yellow', oval(0, -0.03, 0.37)],
    ['blue', (_, y) => y > 0.17],
    ['cream', (x, y) => y > 0.17 && (Math.floor((x + 1) * 16) + Math.floor((y + 1) * 16) * 3) % 11 < 3],
    ['forest', (x, y) => y > 0.72 - 0.19 * Math.sin((x + 1) * 4)],
    ['dark', (_, y) => y > 0.86],
  ]),
  draw('toucan', 'Toucan', [
    ['green', all],
    ['forest', frame(0.87), oval(-0.75, 0.7, 0.35, 0.2), oval(0.8, 0.5, 0.25, 0.35), oval(-0.8, -0.65, 0.25, 0.3)],
    ['brown', rect(-1, 0.68, 1, 0.82)],
    ['dark', oval(-0.18, 0.2, 0.42, 0.62), oval(-0.1, -0.4, 0.36, 0.34), poly([-0.45, 0.6], [-0.05, 0.7], [-0.4, 1], [-0.6, 1])],
    ['cream', oval(0.02, -0.18, 0.28, 0.3)],
    ['orange', both(oval(0.32, -0.35, 0.55, 0.3), (x, y) => x > 0.18 && y > -0.62)],
    ['yellow', both(oval(0.3, -0.42, 0.45, 0.14), (x) => x > 0.18)],
    ['red', both(oval(0.32, -0.35, 0.55, 0.3), (x) => x > 0.7), pair(oval(0.12, 0.68, 0.08))],
    ['blue', oval(-0.02, -0.45, 0.12)],
    ['dark', oval(-0.02, -0.45, 0.05)],
  ]),
  draw('butterfly', 'Butterfly', [
    ['dark', pair(oval(0.52, -0.4, 0.48, 0.5)), pair(oval(0.42, 0.45, 0.4, 0.42))],
    ['orange', pair(oval(0.54, -0.4, 0.36, 0.38)), pair(oval(0.44, 0.45, 0.28, 0.3))],
    ['yellow', pair(oval(0.55, -0.4, 0.22, 0.24)), pair(oval(0.45, 0.45, 0.16, 0.18))],
    ['blue', pair(oval(0.56, -0.4, 0.1)), pair(oval(0.45, 0.45, 0.07))],
    ['brown', oval(0, 0, 0.1, 0.72)],
  ]),
  draw('owl', 'Owl', [
    ['navy', all],
    ['yellow', oval(0.72, -0.72, 0.2)],
    ['brown', oval(0, 0.12, 0.66, 0.78), pair(poly([0.2, -0.5], [0.6, -0.92], [0.62, -0.1]))],
    ['orange', oval(0, 0.45, 0.42, 0.42)],
    ['cream', pair(oval(0.28, -0.22, 0.27)), both(oval(0, 0.45, 0.42, 0.42), (x, y) => (Math.round(x * 11) + Math.round(y * 11) * 2) % 5 === 0)],
    ['dark', pair(oval(0.26, -0.22, 0.14)), rect(-1, 0.88, 1, 1)],
    ['yellow', poly([-0.12, -0.08], [0.12, -0.08], [0, 0.18])],
  ]),
  draw('planet', 'Ringed Planet', [
    ['dark', all],
    ['cream', dots([-0.8, -0.8], [0.3, -0.88], [0.85, 0.75], [-0.6, 0.85], [-0.9, -0.1], [0.1, 0.9])(0.06)],
    ['purple', oval(0, 0, 0.62)],
    ['pink', both(oval(0, 0, 0.62), (x, y) => Math.abs(y + 0.28 + x * 0.2) < 0.1)],
    ['blue', both(oval(0, 0, 0.62), (x, y) => y + x * 0.2 > 0.3)],
    ['orange', (x, y) => {
      const u = x * 0.94 - y * 0.34, v = x * 0.34 + y * 0.94;
      const ringed = (u / 0.98) ** 2 + (v / 0.26) ** 2;
      return ringed <= 1 && ringed > 0.5 && (v > 0 || Math.hypot(x, y) > 0.62);
    }],
    ['teal', oval(0.7, -0.65, 0.14)],
  ]),
  draw('balloon', 'Balloon', [
    ['teal', all],
    ['cream', oval(-0.7, 0.45, 0.28, 0.13), oval(0.72, 0.2, 0.25, 0.12), oval(0.6, 0.85, 0.32, 0.12)],
    ['dark', pair((x, y) => y > 0.2 && y < 0.65 && Math.abs(x - (0.38 - (y - 0.2) * 0.45)) < 0.05)],
    ['red', oval(0, -0.3, 0.66, 0.64)],
    ['yellow', oval(0, -0.3, 0.42, 0.64)],
    ['purple', oval(0, -0.3, 0.18, 0.64)],
    ['orange', both(oval(0, -0.3, 0.66, 0.64), rect(-1, -0.36, 1, -0.2))],
    ['brown', rect(-0.2, 0.62, 0.2, 0.9)],
  ]),
].map((drawAt, level) => drawAt(FIRST_SIZE + level));
