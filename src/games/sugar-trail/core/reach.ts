import { EMPTY } from './types';

/*
 * Reachability works on a padded grid: the picture plus a one-cell walkable border, so ants can go
 * all the way around it. Padded index = (y + 1) * (w + 2) + (x + 1).
 */

export const paddedIndex = (x: number, y: number, w: number): number => (y + 1) * (w + 2) + x + 1;

/** Where ants enter the board: middle of the border below the picture. */
export const gateIndex = (w: number, h: number): number => paddedIndex(w >> 1, h, w);

export interface ReachableCube {
  cube: number;
  /** Padded cell the ant stands on to take the cube. */
  from: number;
}

export interface Reach {
  /** Nearest reachable cube for each color, if any. */
  nearest: Map<number, ReachableCube>;
  /** Breadth-first parent of each visited padded cell; -1 when not visited. */
  parent: Int32Array;
}

/**
 * Breadth-first walk from the gate. Cells are visited nearest first and neighbours in a fixed order,
 * so the first cube met of each color is its nearest one and ties always break the same way.
 * With `wanted`, stops as soon as that color is found; other colors may then be missing.
 */
export function findReach(cells: readonly number[], w: number, h: number, wanted = EMPTY): Reach {
  const pw = w + 2;
  const ph = h + 2;
  const parent = new Int32Array(pw * ph).fill(-1);
  const nearest = new Map<number, ReachableCube>();
  const gate = gateIndex(w, h);
  const queue = new Int32Array(pw * ph);
  let head = 0;
  let tail = 0;
  parent[gate] = gate;
  queue[tail++] = gate;

  while (head < tail) {
    const p = queue[head++]!;
    const px = p % pw;
    const py = (p - px) / pw;
    for (let d = 0; d < 4; d++) {
      const nx = px + (d === 1 ? -1 : d === 2 ? 1 : 0);
      const ny = py + (d === 0 ? -1 : d === 3 ? 1 : 0);
      if (nx < 0 || ny < 0 || nx >= pw || ny >= ph) continue;
      const n = ny * pw + nx;
      if (parent[n] !== -1) continue;
      const inPicture = nx > 0 && ny > 0 && nx <= w && ny <= h;
      if (inPicture) {
        const cube = (ny - 1) * w + nx - 1;
        const color = cells[cube]!;
        if (color !== EMPTY) {
          if (!nearest.has(color)) nearest.set(color, { cube, from: p });
          if (color === wanted) return { nearest, parent };
          continue;
        }
      }
      parent[n] = p;
      queue[tail++] = n;
    }
  }
  return { nearest, parent };
}

/** Gate-to-cell path, following the breadth-first parents. */
export function tracePath(parent: Int32Array, to: number): number[] {
  const path = [to];
  let p = to;
  while (parent[p] !== p) {
    p = parent[p]!;
    path.push(p);
  }
  return path.reverse();
}
