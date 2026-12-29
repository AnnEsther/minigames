import { describe, expect, it } from 'vitest';
import { addSlot, createGame, dispatch } from '../src/games/sugar-trail/core/rules';
import { EMPTY, type GameState, type Level } from '../src/games/sugar-trail/core/types';

/** Digits are colors, dots are gaps. Boxes are [color, ants]. */
function level(rows: string[], queues: [number, number][][], slots = 5): Level {
  let id = 0;
  return {
    id: 't', name: 't', w: rows[0]!.length, h: rows.length, palette: [], slots, solution: [],
    cells: rows.flatMap((r) => [...r].map((c) => (c === '.' ? EMPTY : Number(c)))),
    queues: queues.map((q) => q.map(([color, ants]) => ({ id: id++, color, ants }))),
  };
}
const play = (state: GameState, ...moves: number[]) =>
  moves.reduce((s, q) => dispatch(s, q)!.state, state);

describe('reaching sugar', () => {
  it('leaves an enclosed cube until its wall opens, then sets waiting ants off by themselves', () => {
    const start = createGame(level(['000', '010', '000'], [[[1, 1]], [[0, 8]]]));
    const parked = dispatch(start, 0)!;
    expect(parked.trips).toEqual([]);
    expect(parked.state.slots[0]).toMatchObject({ color: 1, waiting: 1 });
    const opened = dispatch(parked.state, 1)!;
    expect(opened.trips).toHaveLength(9);
    expect(opened.trips.some((t) => t.cube === 4)).toBe(true);
    expect(opened.state.status).toBe('won');
  });

  it('walks around the picture to a cube on the far side', () => {
    const { trips } = dispatch(createGame(level(['010', '000', '000'], [[[1, 1]]])), 0)!;
    expect(trips[0]!.cube).toBe(1);
  });

  it('never squeezes diagonally between cubes', () => {
    // The gap in the middle touches the open corners only diagonally.
    const { trips } = dispatch(createGame(level(['.00.', '0120', '0000', '0000'], [[[1, 1]]])), 0)!;
    expect(trips).toEqual([]);
    const gap = dispatch(createGame(level(['.000', '0.10', '0000'], [[[1, 1]]])), 0)!;
    expect(gap.trips).toEqual([]);
  });

  it('takes cubes in the order the line passes them, to the right from the bottom', () => {
    const { trips } = dispatch(createGame(level(['000', '010', '000'], [[[0, 8]], [[1, 1]]])), 0)!;
    expect(trips.map((t) => t.cube)).toEqual([7, 8, 5, 2, 1, 0, 3, 6]);
  });

  it('clears the whole outline before anything behind it', () => {
    const { trips } = dispatch(createGame(level(Array(5).fill('00000'), [[[0, 25]]])), 0)!;
    expect(trips.map((t) => t.cube + 1)).toEqual([
      23, 24, 25, 20, 15, 10, 5, 4, 3, 2, 1, 6, 11, 16, 21, 22,
      18, 19, 14, 9, 8, 7, 12, 17,
      13,
    ]);
  });

  it('takes each cube once, and only cubes of the right color', () => {
    const lv = level(['0101', '1010', '0101', '1010'], [[[0, 8]], [[1, 8]]]);
    let state = createGame(lv);
    for (const q of [0, 1]) {
      const cells = [...state.cells];
      const result = dispatch(state, q)!;
      for (const trip of result.trips) {
        expect(cells[trip.cube]).toBe(trip.color);
        cells[trip.cube] = EMPTY;
      }
      state = result.state;
    }
    expect(state.status).toBe('won');
  });
});

describe('slots, winning and losing', () => {
  it('frees the slot when the last ant leaves', () => {
    const s = play(createGame(level(['00', '11'], [[[1, 2]], [[0, 2]]])), 0);
    expect(s.slots.every((x) => x === null)).toBe(true);
    expect(s.status).toBe('playing');
  });

  it('serves the oldest box first', () => {
    const s = play(createGame(level(['222', '202', '222'], [[[0, 1], [0, 1]], [[2, 8]]])), 0, 0);
    const { state } = dispatch(s, 1)!;
    expect(state.slots.filter(Boolean)).toHaveLength(1);
    expect(state.slots[1]).toMatchObject({ waiting: 1 });
  });

  it('loses only when every slot is stuck', () => {
    const lv = level(['222', '202', '212', '222'], [[[0, 1]], [[1, 1]], [[2, 10]]], 2);
    const one = play(createGame(lv), 0);
    expect(one.status).toBe('playing');
    const two = play(one, 1);
    expect(two.status).toBe('lost');
    expect(dispatch(two, 2)).toBeNull();
    expect(play(addSlot(two), 2).status).toBe('won');
  });

  it('rejects empty queues and used slots', () => {
    const s = createGame(level(['1'], [[], [[1, 1]]]));
    expect(dispatch(s, 0)).toBeNull();
    expect(dispatch(s, 9)).toBeNull();
    expect(dispatch(s, 1, 9)).toBeNull();
  });

  it('never changes the previous state, so undo is exact, and repeats give the same result', () => {
    const s = createGame(level(['0101', '1010'], [[[0, 4]], [[1, 4]]]));
    const before = structuredClone(s);
    const a = dispatch(s, 0);
    expect(s).toEqual(before);
    expect(dispatch(s, 0)).toEqual(a);
    expect(dispatch(s, 0, 3)!.trips).toEqual(a!.trips);
  });
});
