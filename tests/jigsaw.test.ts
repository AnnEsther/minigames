import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { Cut, planCut } from '../src/games/jigsaw/core/cut';
import { Drawers, DRAWERS } from '../src/games/jigsaw/core/drawers';
import { Pile } from '../src/games/jigsaw/core/pile';
import { Puzzle } from '../src/games/jigsaw/core/puzzle';

describe('cutting', () => {
  it('makes roughly the wanted number of square pieces', () => {
    expect(planCut(24, 1.5)).toEqual({ cols: 6, rows: 4 });
    for (const count of [12, 60, 300, 1000]) for (const aspect of [0.5, 1, 1.78]) {
      const { cols, rows } = planCut(count, aspect);
      expect(Math.abs(cols * rows - count) / count).toBeLessThan(0.2);
    }
  });

  it('gives neighbours exactly the same cut, one with the tab and one with the hole', () => {
    const cut = new Cut(5, 4, 9);
    const key = (x: number, y: number) => `${x.toFixed(6)},${y.toFixed(6)}`;
    for (let piece = 0; piece < cut.count; piece++) {
      const { col, row } = cut.place(piece);
      const mine = new Set(cut.outline(piece).map((p) => key(p.x + col, p.y + row)));
      for (const n of cut.neighbours(piece)) {
        const at = cut.place(n);
        const shared = cut.outline(n).filter((p) => mine.has(key(p.x + at.col, p.y + at.row)));
        expect(shared.length).toBeGreaterThanOrEqual(18);
      }
      const { right, bottom } = cut.sides(piece);
      if (right) expect(cut.sides(piece + 1).left).toBe(-right);
      if (bottom) expect(cut.sides(piece + cut.cols).top).toBe(-bottom);
      expect(Object.values(cut.sides(piece)).includes(0)).toBe(cut.isEdge(piece));
    }
  });
});

describe('locking', () => {
  const at = (puzzle: Puzzle, piece: number, x: number, y: number) => {
    const { col, row } = puzzle.cut.place(piece);
    return puzzle.drop(puzzle.take(piece, 0, 0), x - col, y - row);
  };

  it('locks matching pieces put down close to where they belong', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    expect(at(puzzle, 0, 2, 2)).toEqual([]);
    expect(at(puzzle, 1, 3.15, 2.1)).toEqual([[1, 0]]);
    const group = puzzle.groupAt(1)!;
    expect(group.pieces.sort()).toEqual([0, 1]);
    expect([group.x, group.y]).toEqual([2, 2]);
  });

  it('leaves alone pieces that do not match or lie too far off', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    at(puzzle, 0, 2, 2);
    expect(at(puzzle, 2, 3, 2)).toEqual([]);
    expect(at(puzzle, 1, 3.4, 2)).toEqual([]);
    expect(at(puzzle, 1, 1, 2)).toEqual([]);
    expect(puzzle.groups.size).toBe(3);
  });

  it('moves joined pieces together and closes several joins at once', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    at(puzzle, 0, 2, 2);
    at(puzzle, 1, 3, 2);
    at(puzzle, 4, 2.1, 3.1);
    expect(puzzle.groupAt(0)!.pieces).toHaveLength(3);
    expect(puzzle.placed).toBe(0);
    expect(at(puzzle, 5, 3.1, 2.9)).toHaveLength(2);
    puzzle.drop(puzzle.groupAt(5)!, 3, 1.5);
    expect(puzzle.groupAt(0)).toMatchObject({ x: 3, y: 1.5 });
  });

  it('never hides a piece under a larger part', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    at(puzzle, 11, 2, 2);
    at(puzzle, 0, 4, 2);
    at(puzzle, 1, 5, 2);
    puzzle.drop(puzzle.groupAt(0)!, 1.6, 2);
    expect(puzzle.layers().get(puzzle.groupAt(0)!)).toBe(0);
    expect(puzzle.layers().get(puzzle.groupAt(11)!)).toBe(1);
  });

  it('keeps everything on the mat, stacks what overlaps, and can be finished', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    at(puzzle, 3, 99, -99);
    const group = puzzle.groupAt(3)!;
    expect(puzzle.isOnMat(group.x + 3, group.y)).toBe(true);
    at(puzzle, 8, group.x + 3, group.y);
    expect(puzzle.layers().get(puzzle.groupAt(8)!)).toBe(1);
    expect(puzzle.layers().get(group)).toBe(0);
    puzzle.putBack(puzzle.groupAt(8)!);
    expect(puzzle.groupAt(8)).toBeNull();
    for (let i = 0; i < 12; i++) {
      expect(puzzle.isDone).toBe(false);
      at(puzzle, i, 1.5 + (i % 4), 1.5 + Math.floor(i / 4));
    }
    expect(puzzle.isDone).toBe(true);
    const again = new Puzzle(puzzle.cut, [...puzzle.groups.values()]);
    expect(again.isDone).toBe(true);
  });
});

describe('the frame', () => {
  const put = (puzzle: Puzzle, piece: number, dx = 0, dy = 0) => puzzle.drop(puzzle.take(piece, 0, 0), puzzle.home.x + dx, puzzle.home.y + dy);

  it('holds pieces put down where they belong, even without a neighbour', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    expect(put(puzzle, 0, 0.1, -0.1)).toEqual([]);
    expect(puzzle.groupAt(0)).toMatchObject({ ...puzzle.home, fixed: true });
    put(puzzle, 11, 0.2);
    expect(puzzle.placed).toBe(2);
    expect(puzzle.groupAt(11)).toBe(puzzle.groupAt(0));
    expect(put(puzzle, 1, 0.1)).toEqual([[1, 0]]);
  });

  it('leaves pieces in the wrong place loose, on top of the fixed ones', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    put(puzzle, 0);
    put(puzzle, 6, 0.6);
    put(puzzle, 7, 0.6);
    expect(puzzle.placed).toBe(1);
    const loose = puzzle.groupAt(6)!;
    expect(loose).toMatchObject({ fixed: false, pieces: [6, 7] });
    puzzle.drop(loose, puzzle.home.x - 1.9, puzzle.home.y - 1);
    expect(loose.fixed).toBe(false);
    expect(puzzle.layers().get(loose)).toBe(1);
    expect(puzzle.layers().get(puzzle.fixed!)).toBe(0);
    puzzle.drop(loose, puzzle.home.x + 0.1, puzzle.home.y);
    expect(puzzle.placed).toBe(3);
  });

  it('is remembered by position alone', () => {
    const puzzle = new Puzzle(new Cut(4, 3, 1));
    for (const piece of [0, 5, 11]) put(puzzle, piece);
    put(puzzle, 3, -1);
    const again = new Puzzle(puzzle.cut, [...puzzle.groups.values()]);
    expect([again.placed, again.groups.size]).toEqual([3, 2]);
  });
});

describe('drawers', () => {
  it('keep every piece in one place, in the order given', () => {
    const drawers = new Drawers([[1, 2, 3]]);
    expect(drawers.lists).toHaveLength(DRAWERS);
    drawers.put(3, { drawer: 0, index: 0 });
    drawers.put(2, { drawer: 4, index: 0 });
    expect([drawers.lists[0], drawers.lists[4]]).toEqual([[3, 1], [2]]);
    expect(drawers.find(1)).toEqual({ drawer: 0, index: 1 });
    drawers.remove(1);
    expect(drawers.find(1)).toBeNull();
  });
});

describe('the pile', () => {
  beforeAll(() => RAPIER.init());

  it('falls into a heap that comes to rest on the table, one piece on another', () => {
    for (const [cols, rows] of [[6, 4], [15, 10]] as const) {
      const pile = new Pile(RAPIER, new Cut(cols, rows, 2));
      pile.pour(Array.from({ length: cols * rows }, (_, i) => i));
      // Every heap is different, and about one in 200 needs over 20 seconds.
      pile.settle(60);
      expect(pile.step(1 / 60), `${cols * rows} pieces`).toBe(false);
      const poses = [...pile.pieces].map((p) => pile.pose(p));
      for (const p of poses) {
        expect(p.y).toBeGreaterThan(0);
        expect(Math.min(p.x, p.z)).toBeGreaterThan(-0.1);
        expect(Math.max(p.x, p.z)).toBeLessThan(pile.size + 0.1);
      }
      expect(Math.max(...poses.map((p) => p.y))).toBeGreaterThan(0.3);
      pile.dispose();
    }
  });

  it('drops what lay on a piece when that is taken', () => {
    const pile = new Pile(RAPIER, new Cut(4, 3, 2));
    const flat = { x: 2, z: 2, qx: 0, qy: 0, qz: 0, qw: 1 };
    pile.add(0, { ...flat, y: 0.1 });
    pile.add(1, { ...flat, y: 0.3 });
    pile.settle(5);
    expect(pile.pose(1).y).toBeGreaterThan(0.17);
    pile.remove(0);
    pile.settle(5);
    expect(pile.pose(1).y).toBeLessThan(0.1);
  });
});
