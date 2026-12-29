import { describe, expect, it } from 'vitest';
import { GAP, MarchPlanner, nextCrew, type March } from '../src/games/sugar-trail/core/march';
import { lapCells } from '../src/games/sugar-trail/core/reach';
import { createGame, dispatch } from '../src/games/sugar-trail/core/rules';
import { EMPTY, type Level } from '../src/games/sugar-trail/core/types';
import { unpackLevel, type PackedLevel } from '../src/games/sugar-trail/levels/format';
import data from '../src/games/sugar-trail/levels/levels.json';

const levels = data as unknown as PackedLevel[];

function marchLevel(level: Level): { cube: number; march: March }[] {
  const planner = new MarchPlanner(level.w, level.h, level.cells);
  let state = createGame(level);
  const walks: { cube: number; march: March }[] = [];
  for (const q of level.solution) {
    const result = dispatch(state, q)!;
    const waiting = [...result.trips];
    while (waiting.length) {
      const crew = nextCrew(waiting);
      const march = planner.plan(crew.map((t) => t.cube), 0);
      const trip = crew[march.index]!;
      waiting.splice(waiting.indexOf(trip), 1);
      walks.push({ cube: trip.cube, march });
    }
    state = result.state;
  }
  return walks;
}

describe('the line of ants', () => {
  it('finishes one layer of a box before starting the next', () => {
    const trip = (boxId: number, cube: number, depth: number) => ({ boxId, color: 0, cube, depth });
    const crew = nextCrew([trip(1, 5, 1), trip(2, 9, 1), trip(1, 6, 1), trip(1, 7, 2), trip(1, 8, 1)]);
    expect(crew.map((t) => t.cube)).toEqual([5, 6]);
  });

  it('goes around the whole border, one step at a time', () => {
    const lap = [...lapCells(3, 2)];
    expect(lap).toHaveLength(14);
    expect(new Set(lap).size).toBe(14);
    // Starts below the middle column, first step to the right, ends just left of the start.
    expect(lap.slice(0, 2)).toEqual([17, 18]);
    expect(lap.at(-1)).toBe(16);
  });

  it.each(levels.map((l) => [l.name, l] as const))('%s: evenly spaced, one direction, never touching', (_, packed) => {
    const level = unpackLevel(packed);
    const pw = level.w + 2;
    const position = new Map([...lapCells(level.w, level.h)].map((p, i) => [p, i]));
    const walks = marchLevel(level);
    const openAt = new Map<number, number>();
    const taken = new Map<number, number>();
    for (const { cube, march } of walks) taken.set(cube, march.start + march.take);
    level.cells.forEach((c, i) => c !== EMPTY && openAt.set((Math.floor(i / level.w) + 1) * pw + (i % level.w) + 1, taken.get(i)!));

    const problems: string[] = [];
    const byTick = new Map<number, [number, number][]>();
    let last = -GAP;
    for (const { cube, march: { start, cells, take } } of walks) {
      if (start - last < GAP || start % GAP) problems.push(`start ${start} after ${last}`);
      last = start;
      const cubeCell = (Math.floor(cube / level.w) + 1) * pw + (cube % level.w) + 1;
      if (![1, pw].includes(Math.abs(cells[take]! - cubeCell))) problems.push('takes a cube it is not beside');
      if (position.get(cells[0]!) !== 0 || position.get(cells.at(-1)!) !== position.size - 1) problems.push('partial lap');
      const border = cells.flatMap((p) => position.get(p) ?? []);
      if (border.some((at, i) => i > 0 && at < border[i - 1]!)) problems.push('walks part of the lap twice');
      cells.forEach((p, i) => {
        const next = cells[i + 1];
        if ((openAt.get(p) ?? -1) >= start + i) problems.push('walks through sugar');
        if (next === undefined) return;
        if (![1, pw].includes(Math.abs(next - p))) problems.push('jumps');
        const a = position.get(p), b = position.get(next);
        if (a !== undefined && b !== undefined && b !== a + 1) problems.push('walks the border backwards');
        // Positions at the tick and halfway to the next one.
        const at = byTick.get((start + i) * 2) ?? [];
        at.push([p % pw, Math.floor(p / pw)]);
        byTick.set((start + i) * 2, at);
        const half = byTick.get((start + i) * 2 + 1) ?? [];
        half.push([((p % pw) + (next % pw)) / 2, (Math.floor(p / pw) + Math.floor(next / pw)) / 2]);
        byTick.set((start + i) * 2 + 1, half);
      });
    }
    let closest = Infinity;
    for (const ants of byTick.values()) {
      for (let i = 0; i < ants.length; i++) {
        for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(ants[i]![0] - ants[j]![0], ants[i]![1] - ants[j]![1]));
      }
    }
    expect(problems.slice(0, 5)).toEqual([]);
    expect(closest).toBeGreaterThanOrEqual(1);
  });
});
