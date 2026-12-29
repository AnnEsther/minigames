import { EMPTY, type Level } from '../core/types';

/** Compact form of a level, used in levels.json. */
export interface PackedLevel {
  id: string;
  name: string;
  w: number;
  slots: number;
  palette: string[];
  /** One character per cell: a palette digit, or a dot for no cube. */
  cells: string;
  /** Per queue, front first: [color, ants]. */
  queues: [number, number][][];
  solution: string;
  /** Share of games a careless simulated player wins. */
  winRate: number;
}

export function packLevel(level: Level, winRate: number): PackedLevel {
  return {
    id: level.id, name: level.name, w: level.w, slots: level.slots, palette: level.palette,
    cells: level.cells.map((c) => (c === EMPTY ? '.' : c)).join(''),
    queues: level.queues.map((q) => q.map((b) => [b.color, b.ants])),
    solution: level.solution.join(''),
    winRate,
  };
}

export function unpackLevel(packed: PackedLevel): Level {
  let id = 0;
  return {
    id: packed.id, name: packed.name, w: packed.w, h: packed.cells.length / packed.w,
    slots: packed.slots, palette: packed.palette, cells: unpackCells(packed.cells),
    queues: packed.queues.map((q) => q.map(([color, ants]) => ({ id: id++, color, ants }))),
    solution: [...packed.solution].map(Number),
  };
}

export const unpackCells = (cells: string): number[] => [...cells].map((c) => (c === '.' ? EMPTY : Number(c)));

/** Changes whenever the level does, so an old saved game is never loaded into a different puzzle. */
export function levelRevision(packed: PackedLevel): string {
  let hash = 5381;
  for (const ch of packed.cells + JSON.stringify(packed.queues) + packed.slots) hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}
