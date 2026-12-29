import { EMPTY } from './types';

/*
 * Reachability works on a padded grid: the picture plus a one-cell walkable border, so ants can go
 * all the way around it. Padded index = (y + 1) * (w + 2) + (x + 1).
 */

export const paddedIndex = (x: number, y: number, w: number): number => (y + 1) * (w + 2) + x + 1;

const laps = new Map<string, Int32Array>();

/**
 * The border cells in walking order: clockwise from the middle of the bottom edge, all the way round,
 * ending just right of the start. Ants only ever walk the border in this direction.
 */
export function lapCells(w: number, h: number): Int32Array {
  const key = `${w}x${h}`;
  let lap = laps.get(key);
  if (!lap) {
    const cells: number[] = [];
    const start = w >> 1;
    for (let x = start; x > -1; x--) cells.push(paddedIndex(x, h, w));
    for (let y = h; y > -1; y--) cells.push(paddedIndex(-1, y, w));
    for (let x = -1; x < w; x++) cells.push(paddedIndex(x, -1, w));
    for (let y = -1; y < h; y++) cells.push(paddedIndex(w, y, w));
    for (let x = w; x > start; x--) cells.push(paddedIndex(x, h, w));
    lap = Int32Array.from(cells);
    laps.set(key, lap);
  }
  return lap;
}

/**
 * The cube of each color that an ant gets to first, for colors that can be reached at all. Ants follow
 * the border and step inside at the nearest point, so distance is: along the lap, then straight in.
 * Ties go to the lower cube index, so the same picture always gives the same answer.
 */
export function findReach(cells: readonly number[], w: number, h: number): Map<number, number> {
  const pw = w + 2;
  const lap = lapCells(w, h);
  const cost = new Int32Array(pw * (h + 2)).fill(-1);
  const queue = new Int32Array(cost.length);
  const nearest = new Map<number, number>();
  const best = new Map<number, number>();
  let tail = 0;
  for (const p of lap) {
    cost[p] = tail;
    queue[tail++] = p;
  }
  // All border cells start the search together, so each inside cell is entered from its nearest edge.
  for (let head = 0; head < tail; head++) {
    const p = queue[head]!;
    const px = p % pw;
    const py = (p - px) / pw;
    const next = cost[p]! + 1;
    for (let d = 0; d < 4; d++) {
      const nx = px + (d === 1 ? -1 : d === 2 ? 1 : 0);
      const ny = py + (d === 0 ? -1 : d === 3 ? 1 : 0);
      if (nx < 1 || ny < 1 || nx > w || ny > h) continue;
      const cube = (ny - 1) * w + nx - 1;
      const color = cells[cube]!;
      if (color === EMPTY) {
        const n = ny * pw + nx;
        if (cost[n] !== -1) continue;
        cost[n] = next;
        queue[tail++] = n;
        continue;
      }
      const known = best.get(color) ?? Infinity;
      if (next < known || (next === known && cube < nearest.get(color)!)) {
        best.set(color, next);
        nearest.set(color, cube);
      }
    }
  }
  return nearest;
}
