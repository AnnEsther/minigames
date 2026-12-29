import { EMPTY } from './types';

/*
 * Reachability works on a padded grid: the picture plus a one-cell walkable border, so ants can go
 * all the way around it. Padded index = (y + 1) * (w + 2) + (x + 1).
 */

export const paddedIndex = (x: number, y: number, w: number): number => (y + 1) * (w + 2) + x + 1;

const laps = new Map<string, Int32Array>();

/**
 * The border cells in walking order: from the middle of the bottom edge to the right, up, across the top
 * and down the left side, ending just left of the start. Ants only ever walk the border in this direction.
 */
export function lapCells(w: number, h: number): Int32Array {
  const key = `${w}x${h}`;
  let lap = laps.get(key);
  if (!lap) {
    const cells: number[] = [];
    const start = w >> 1;
    for (let x = start; x < w; x++) cells.push(paddedIndex(x, h, w));
    for (let y = h; y > -1; y--) cells.push(paddedIndex(w, y, w));
    for (let x = w; x > -1; x--) cells.push(paddedIndex(x, -1, w));
    for (let y = -1; y < h; y++) cells.push(paddedIndex(-1, y, w));
    for (let x = -1; x < start; x++) cells.push(paddedIndex(x, h, w));
    lap = Int32Array.from(cells);
    laps.set(key, lap);
  }
  return lap;
}

/** How many cubes deep each cube sits, counted from the outside. The ones on the outline are 1. */
export function cubeDepths(cells: readonly number[], w: number, h: number): Int32Array {
  const depth = new Int32Array(cells.length).fill(-1);
  let layer: number[] = [];
  const open: number[] = [];
  let level = 1;
  const visit = (cell: number): void => {
    if (depth[cell] !== -1) return;
    const empty = cells[cell] === EMPTY;
    depth[cell] = empty ? level - 1 : level;
    (empty ? open : layer).push(cell);
  };
  const visitAround = (cell: number): void => {
    const x = cell % w;
    if (x > 0) visit(cell - 1);
    if (x < w - 1) visit(cell + 1);
    if (cell >= w) visit(cell - w);
    if (cell < cells.length - w) visit(cell + w);
  };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  for (;;) {
    // Gaps cost nothing to cross, so finish them before going one cube deeper.
    while (open.length) visitAround(open.pop()!);
    if (!layer.length) return depth;
    const outline = layer;
    layer = [];
    level++;
    outline.forEach(visitAround);
  }
}

/**
 * The next cube of each color for an ant to take, for colors that can be reached at all. Cubes with a
 * lower `depth` go first, so the outline is cleared before anything behind it. Within that, cubes go in
 * the order the line passes them, each counted from the nearest place to step in from the border.
 */
export function findReach(cells: readonly number[], w: number, h: number, depth: ArrayLike<number> = cubeDepths(cells, w, h)): Map<number, number> {
  const pw = w + 2;
  const lap = lapCells(w, h);
  /** Where along the lap to step inside for each cell. */
  const entry = new Int32Array(pw * (h + 2)).fill(-1);
  const seen = new Uint8Array(cells.length);
  const queue = new Int32Array(entry.length);
  const next = new Map<number, number>();
  const best = new Map<number, number>();
  let tail = 0;
  for (const p of lap) {
    entry[p] = tail;
    queue[tail++] = p;
  }
  // All border cells start the search together, so everything is first met from its nearest entry.
  for (let head = 0; head < tail; head++) {
    const p = queue[head]!;
    const px = p % pw;
    const py = (p - px) / pw;
    for (let d = 0; d < 4; d++) {
      const nx = px + (d === 1 ? -1 : d === 2 ? 1 : 0);
      const ny = py + (d === 0 ? -1 : d === 3 ? 1 : 0);
      if (nx < 1 || ny < 1 || nx > w || ny > h) continue;
      const cube = (ny - 1) * w + nx - 1;
      const color = cells[cube]!;
      if (color === EMPTY) {
        const n = ny * pw + nx;
        if (entry[n] !== -1) continue;
        entry[n] = entry[p]!;
        queue[tail++] = n;
      } else if (!seen[cube]) {
        seen[cube] = 1;
        const order = depth[cube]! * lap.length + entry[p]!;
        if (order >= (best.get(color) ?? Infinity)) continue;
        best.set(color, order);
        next.set(color, cube);
      }
    }
  }
  return next;
}
