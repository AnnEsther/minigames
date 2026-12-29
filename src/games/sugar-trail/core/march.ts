import { lapCells } from './reach';
import { EMPTY, type AntTrip } from './types';

/** One ant's walk: the padded cell it stands on at each tick, from the start of the lap to its end. */
export interface March {
  /** Tick at which the ant stands on the first cell. */
  start: number;
  cells: number[];
  /** Position in `cells` where the ant takes its cube. It never stops walking to do so. */
  take: number;
}

/** Ticks between one ant and the next, which is also the gap between them in cells. */
export const GAP = 2;
/** How far ahead walks may be booked. Must be a power of two. */
const BOOKED = 2048;
/** Extra steps an ant may take inside the picture to avoid others, tried in this order. */
const DETOURS = [0, 2, 4];
/** How far along the border from its way in an ant may come back out. */
const DOORWAY = 8;
/** How many waiting trips to choose from, so one narrow gap doesn't hold up the whole line. */
const CHOICES = 32;
const FAR = 1 << 29;

/**
 * The trips that may go next: one box at a time, so each color marches together, and one layer at a time,
 * so nobody heads inside before the outline is done. Within these, ants may swap to keep the line even.
 */
export function nextCrew(waiting: readonly AntTrip[]): AntTrip[] {
  const first = waiting[0]!;
  const box = waiting.filter((t) => t.boxId === first.boxId);
  const end = box.findIndex((t) => t.depth !== first.depth);
  return end < 0 ? box : box.slice(0, end);
}

interface Goal {
  index: number;
  cell: number;
  /** Steps to the cube from every cell. */
  toCube: Int32Array;
  /** Steps to the way out from every cell. */
  toExit: Int32Array;
  /** Lap positions from which to step inside, nearest first. */
  entries: number[];
}

interface Search {
  /** The walk so far. */
  cells: number[];
  start: number;
  entry: number;
  goal: Goal;
  /** Extra steps allowed on the way in, and again on the way out. */
  detour: number;
  tried: Set<number>;
}

/**
 * Plans walks so that ants never meet. Every ant moves one cell per tick without stopping: along
 * the border, straight in to its cube, back out, and on around the border to the end.
 *
 * Starts are always an even number of ticks apart. On a grid that means two ants are never on
 * neighbouring cells at the same tick, so keeping them off the same cell is enough to keep them apart.
 */
export class MarchPlanner {
  private readonly lap: Int32Array;
  private readonly lapPosition: Int32Array;
  private readonly size: number;
  private readonly steps: number[];
  /** The tick from which each cell can be walked on; FAR while its cube is there. */
  private readonly openAt: Int32Array;
  /** Which tick each cell is booked for, in a table that wraps around. */
  private readonly booked: Int32Array;
  private readonly queue: Int32Array;
  private lastStart = -GAP;

  constructor(private readonly w: number, h: number, cells: readonly number[]) {
    const pw = w + 2;
    this.size = pw * (h + 2);
    this.steps = [-pw, -1, 1, pw];
    this.lap = lapCells(w, h);
    this.lapPosition = new Int32Array(this.size).fill(-1);
    this.lap.forEach((p, i) => (this.lapPosition[p] = i));
    this.openAt = new Int32Array(this.size);
    cells.forEach((c, i) => c !== EMPTY && (this.openAt[this.padded(i)] = FAR));
    this.booked = new Int32Array(BOOKED * this.size).fill(-1);
    this.queue = new Int32Array(this.size);
  }

  /**
   * Book the walk of the next ant in line, starting at `earliest` or as soon after it as possible.
   * Any of the first few `cubes` may go next, preferring earlier ones, so that the line has no holes.
   * All of them end up taken, so the order makes no difference to the game.
   */
  plan(cubes: readonly number[], earliest: number): March & { index: number } {
    const goals: Goal[] = [];
    for (let index = 0; index < Math.min(cubes.length, CHOICES); index++) {
      const goal = this.aim(cubes[index]!, index);
      if (goal) goals.push(goal);
    }
    if (!goals.length) throw new Error('No way to any of these cubes');

    let start = Math.max(earliest, this.lastStart + GAP);
    start += start % GAP;
    for (; ; start += GAP) {
      let clear = 0;
      while (clear < this.lap.length && this.isFree(this.lap[clear]!, start + clear)) clear++;
      for (const detour of DETOURS) {
        for (const goal of goals) {
          const walk = this.walk(start, clear, goal, detour);
          if (!walk) continue;
          walk.cells.forEach((p, i) => (this.booked[this.slot(p, start + i)] = start + i));
          // Leave time for the cube to be lifted before anyone walks where it was.
          this.openAt[goal.cell] = start + walk.take + 2;
          this.lastStart = start;
          return { start, index: goal.index, ...walk };
        }
      }
    }
  }

  /** Measure the ways to a cube; null while others still wall it in. */
  private aim(cube: number, index: number): Goal | null {
    const cell = this.padded(cube);
    const toCube = new Int32Array(this.size);
    this.measureFrom([cell], toCube);
    const reach = (i: number): number => toCube[this.lap[i]!]!;
    let nearest = 0;
    this.lap.forEach((_, i) => { if (reach(i) < reach(nearest)) nearest = i; });
    if (reach(nearest) === FAR) return null;
    const entries: number[] = [];
    for (let i = Math.max(0, nearest - DOORWAY); i <= Math.min(this.lap.length - 1, nearest + DOORWAY); i++) if (reach(i) < FAR) entries.push(i);
    entries.sort((a, b) => reach(a) - reach(b) || a - b);
    const toExit = new Int32Array(this.size);
    this.measureFrom(this.lap.subarray(nearest, nearest + DOORWAY + 1), toExit);
    return { index, cell, toCube, toExit, entries };
  }

  private padded(cube: number): number {
    const x = cube % this.w;
    return ((cube - x) / this.w + 1) * (this.w + 2) + x + 1;
  }

  private slot(p: number, tick: number): number {
    return (tick & (BOOKED - 1)) * this.size + p;
  }

  private isFree(p: number, tick: number): boolean {
    return this.openAt[p]! <= tick && this.booked[this.slot(p, tick)] !== tick;
  }

  /** Steps from every cell to the nearest source, through cleared cells inside the picture. */
  private measureFrom(sources: ArrayLike<number> & Iterable<number>, out: Int32Array): void {
    out.fill(FAR);
    let tail = 0;
    for (const p of sources) {
      out[p] = 0;
      this.queue[tail++] = p;
    }
    for (let head = 0; head < tail; head++) {
      const p = this.queue[head]!;
      // The border is only a way in and out; nobody cuts across it.
      if (this.lapPosition[p]! >= 0 && out[p]! > 0) continue;
      for (const step of this.steps) {
        const n = p + step;
        if (n < 0 || n >= this.size || out[n] !== FAR || this.openAt[n] === FAR) continue;
        if (this.lapPosition[p]! >= 0 && this.lapPosition[n]! >= 0) continue;
        out[n] = out[p]! + 1;
        this.queue[tail++] = n;
      }
    }
  }

  private walk(start: number, clear: number, goal: Goal, detour: number): { cells: number[]; take: number } | null {
    const nearest = goal.toCube[this.lap[goal.entries[0]!]!]!;
    for (const entry of goal.entries) {
      const extra = goal.toCube[this.lap[entry]!]! - nearest;
      if (extra > detour) break;
      if (entry >= clear) continue;
      const cells = Array.from(this.lap.subarray(0, entry + 1));
      const take = this.goIn({ cells, start, entry, goal, detour, tried: new Set() }, detour - extra);
      if (take >= 0) return { cells, take };
    }
    return null;
  }

  /** Extends the walk to a cell beside the cube and back out. Returns where the cube is taken, or -1. */
  private goIn(search: Search, spare: number): number {
    const { cells, goal: { toCube } } = search;
    const p = cells.at(-1)!;
    const left = toCube[p]!;
    if (left === 1) {
      const take = cells.length - 1;
      return this.goOut(search, search.detour) ? take : -1;
    }
    for (const next of this.nextCells(search, toCube, spare, 0)) {
      if (this.lapPosition[next]! >= 0) continue;
      cells.push(next);
      const take = this.goIn(search, spare - (toCube[next]! - left + 1));
      if (take >= 0) return take;
      cells.pop();
    }
    return -1;
  }

  /** Never comes out behind the way in: that would mean walking part of the lap twice. */
  private goOut(search: Search, spare: number): boolean {
    const { cells, start, entry, goal: { toExit } } = search;
    const p = cells.at(-1)!;
    const position = this.lapPosition[p]!;
    if (position >= 0) {
      if (position < entry) return false;
      const rest = this.lap.length - position;
      for (let i = 1; i < rest; i++) if (!this.isFree(this.lap[position + i]!, start + cells.length - 1 + i)) return false;
      for (let i = 1; i < rest; i++) cells.push(this.lap[position + i]!);
      return true;
    }
    const left = toExit[p]!;
    for (const next of this.nextCells(search, toExit, spare, 1)) {
      cells.push(next);
      if (this.goOut(search, spare - (toExit[next]! - left + 1))) return true;
      cells.pop();
    }
    return false;
  }

  /** Free cells to step to next, shortest way first, each tried only once per search. */
  private nextCells({ cells, start, tried }: Search, distance: Int32Array, spare: number, stage: number): number[] {
    const p = cells.at(-1)!;
    const tick = start + cells.length;
    const found: number[] = [];
    for (const step of this.steps) {
      const n = p + step;
      const d = distance[n] ?? FAR;
      if (d === FAR || d - distance[p]! + 1 > spare || !this.isFree(n, tick)) continue;
      const key = (tick * this.size + n) * 2 + stage;
      if (tried.has(key)) continue;
      tried.add(key);
      found.push(n);
    }
    return found.sort((a, b) => distance[a]! - distance[b]!);
  }
}
