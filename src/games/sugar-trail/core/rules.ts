import { cubeDepths, findReach } from './reach';
import { EMPTY, type ActiveBox, type AntTrip, type GameState, type Level } from './types';

export interface MoveResult {
  state: GameState;
  /** Trips in the order the cubes are taken. */
  trips: AntTrip[];
}

export function createGame(level: Level): GameState {
  return {
    w: level.w,
    h: level.h,
    cells: [...level.cells],
    queues: level.queues.map((q) => [...q]),
    slots: new Array<ActiveBox | null>(level.slots).fill(null),
    seq: 0,
    status: level.cells.every((c) => c === EMPTY) ? 'won' : 'playing',
  };
}

export const canDispatch = (state: GameState, queue: number): boolean =>
  state.status === 'playing' && !!state.queues[queue]?.length && state.slots.includes(null);

/**
 * Send the front box of a queue into a free slot and let every ant that can reach sugar take it.
 * Returns null when the move isn't allowed. `slot` only affects where the box is shown.
 */
export function dispatch(state: GameState, queue: number, slot = state.slots.indexOf(null)): MoveResult | null {
  if (!canDispatch(state, queue) || state.slots[slot] !== null) return null;
  const [box, ...rest] = state.queues[queue]!;
  const slots = [...state.slots];
  slots[slot] = { id: box!.id, color: box!.color, waiting: box!.ants, seq: state.seq };
  return settle({
    ...state,
    queues: state.queues.map((q, i) => (i === queue ? rest : q)),
    slots,
    seq: state.seq + 1,
  });
}

/** Add an empty slot. Also rescues a lost game. */
export function addSlot(state: GameState): GameState {
  if (state.status === 'won') return state;
  return { ...state, slots: [...state.slots, null], status: 'playing' };
}

function settle(state: GameState): MoveResult {
  const cells = [...state.cells];
  const slots = state.slots.map((s) => (s ? { ...s } : null));
  const byAge = slots.filter((s) => s !== null).sort((a, b) => a.seq - b.seq);
  // Measured once, so cubes uncovered by this move wait until the rest of the outline is done.
  const depths = cubeDepths(cells, state.w, state.h);
  const trips: AntTrip[] = [];

  for (;;) {
    if (!byAge.some((b) => b.waiting > 0)) break;
    const nearest = findReach(cells, state.w, state.h, depths);
    const box = byAge.find((b) => b.waiting > 0 && nearest.has(b.color));
    if (!box) break;
    const cube = nearest.get(box.color)!;
    cells[cube] = EMPTY;
    box.waiting--;
    trips.push({ boxId: box.id, color: box.color, cube, depth: depths[cube]! });
  }

  const remaining = slots.map((s) => (s && s.waiting > 0 ? s : null));
  const cleared = cells.every((c) => c === EMPTY);
  const status = cleared ? 'won' : remaining.includes(null) ? 'playing' : 'lost';
  return { state: { ...state, cells, slots: remaining, status }, trips };
}
