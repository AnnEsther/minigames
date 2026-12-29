/*
 * Building blocks for pictures drawn in code. Coordinates run from -1 to 1, with y pointing down.
 */
export type Shape = (x: number, y: number) => boolean;

export const all: Shape = () => true;
export const oval = (cx: number, cy: number, rx: number, ry = rx): Shape => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
export const rect = (x0: number, y0: number, x1: number, y1: number): Shape => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
/** The same shape on both sides. */
export const pair = (s: Shape): Shape => (x, y) => s(Math.abs(x), y);
export const both = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && b(x, y);
export const poly = (...p: [number, number][]): Shape => (x, y) => {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]!, [xj, yj] = p[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
export const frame = (from: number): Shape => (x, y) => Math.max(Math.abs(x), Math.abs(y)) > from;
export const dots = (...points: [number, number][]) => (r: number): Shape => (x, y) => points.some(([a, b]) => Math.hypot(x - a, y - b) <= r);
