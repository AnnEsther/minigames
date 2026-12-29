import { findReach } from './reach';
import { createRng, randomInt, shuffle, type Rng } from '../../../shared/rng';
import { canDispatch, createGame, dispatch } from './rules';
import { EMPTY, QUEUE_COUNT, SLOT_COUNT, type Box, type GameState, type Level, type Picture } from './types';

export interface GenerateOptions {
  seed: number;
  /** Typical number of ants in a box. */
  boxSize: number;
  /** 0 to 1: how often the recorded winning order parks a box that can't eat yet. */
  trickiness?: number;
  slots?: number;
}

export function countColors(cells: readonly number[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const c of cells) if (c !== EMPTY) counts.set(c, (counts.get(c) ?? 0) + 1);
  return counts;
}

/**
 * Turn a picture into a level that can always be won: find an order of boxes that clears it, then deal
 * that order across the queues. Playing the same order back is a win whatever queue each box is in.
 */
export function generateLevel(picture: Picture, options: GenerateOptions): Level {
  const slots = options.slots ?? SLOT_COUNT;
  let boxSize = options.boxSize;
  for (let attempt = 0; attempt < 60; attempt++) {
    const rng = createRng(options.seed + attempt * 7919);
    if (attempt > 0 && attempt % 20 === 0) boxSize = Math.max(3, Math.round(boxSize * 0.7));
    const easing = 1 - attempt / 60;
    const order = findWinningOrder(picture, splitIntoBoxes(picture, boxSize, rng), slots, (options.trickiness ?? 0.3) * easing, rng);
    if (!order) continue;
    const level = deal(picture, order, slots, rng);
    if (replayWins(level)) return level;
  }
  throw new Error(`Could not build a winnable level from "${picture.name}"`);
}

function splitIntoBoxes(picture: Picture, boxSize: number, rng: Rng): Box[] {
  const boxes: Box[] = [];
  for (const [color, count] of countColors(picture.cells)) {
    let left = count;
    while (left > 0) {
      let ants = Math.max(2, Math.round(boxSize * (0.7 + rng() * 0.6)));
      // Don't leave a tiny last box.
      if (left - ants < boxSize * 0.4) ants = left;
      boxes.push({ id: boxes.length, color, ants });
      left -= ants;
    }
  }
  return boxes;
}

/** How many cubes deep each color sits on average, counted from the outside. */
export function colorDepths(picture: Picture): Map<number, number> {
  const { w, h, cells } = picture;
  const depth = new Array<number>(cells.length).fill(Infinity);
  // Repeated sweeps settle quickly because depths only ever drop.
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < cells.length; i++) {
      const x = i % w;
      const y = (i - x) / w;
      const around = Math.min(
        x > 0 ? depth[i - 1]! : 0, x < w - 1 ? depth[i + 1]! : 0,
        y > 0 ? depth[i - w]! : 0, y < h - 1 ? depth[i + w]! : 0,
      );
      const next = around + (cells[i] === EMPTY ? 0 : 1);
      if (next < depth[i]!) {
        depth[i] = next;
        changed = true;
      }
    }
  }
  const totals = new Map<number, number>();
  cells.forEach((c, i) => c !== EMPTY && totals.set(c, (totals.get(c) ?? 0) + depth[i]!));
  for (const [color, count] of countColors(cells)) totals.set(color, totals.get(color)! / count);
  return totals;
}

/**
 * Play the picture to the end, choosing boxes freely. While slots are spare it sometimes parks a deeply
 * buried color, which puts tempting but useless boxes at the front of the queues.
 */
function findWinningOrder(picture: Picture, boxes: Box[], slots: number, trickiness: number, rng: Rng): Box[] | null {
  const depths = colorDepths(picture);
  const pool = shuffle([...boxes], rng);
  const order: Box[] = [];
  let state = createGame({ ...picture, queues: [[]], slots, solution: [] });
  while (state.status === 'playing') {
    const { nearest } = findReach(state.cells, state.w, state.h);
    const blocked = pool.filter((b) => !nearest.has(b.color));
    const useful = pool.filter((b) => nearest.has(b.color));
    const free = state.slots.filter((s) => s === null).length;
    const send = (box: Box) => dispatch({ ...state, queues: [[box]] }, 0)!.state;
    let box: Box | undefined;
    if (blocked.length && free > 1 && rng() < trickiness) {
      box = blocked.reduce((a, b) => (depths.get(b.color)! > depths.get(a.color)! ? b : a));
    } else {
      box = useful.find((b) => send(b).status !== 'lost') ?? useful[0] ?? blocked[0];
    }
    if (!box) return null;
    pool.splice(pool.indexOf(box), 1);
    order.push(box);
    state = send(box);
  }
  return state.status === 'won' && !pool.length ? order : null;
}

function deal(picture: Picture, order: Box[], slots: number, rng: Rng): Level {
  const queues: Box[][] = Array.from({ length: QUEUE_COUNT }, () => []);
  const solution: number[] = [];
  // Each round gives every queue one box, in random order, so queues stay even.
  let round: number[] = [];
  for (const box of order) {
    if (!round.length) round = shuffle([...queues.keys()], rng);
    const q = round.pop()!;
    queues[q]!.push(box);
    solution.push(q);
  }
  return { ...picture, queues, slots, solution };
}

export function replayWins(level: Level): boolean {
  let state = createGame(level);
  for (const q of level.solution) {
    const result = dispatch(state, q);
    if (!result) return false;
    state = result.state;
  }
  return state.status === 'won';
}

/** Share of games won by a careless player who usually, but not always, picks a box that can eat now. */
export function measureWinRate(level: Level, plays: number, seed = 1): number {
  const rng = createRng(seed);
  let wins = 0;
  for (let i = 0; i < plays; i++) {
    let state: GameState = createGame(level);
    while (state.status === 'playing') {
      const options = [...state.queues.keys()].filter((q) => canDispatch(state, q));
      const { nearest } = findReach(state.cells, state.w, state.h);
      const useful = options.filter((q) => nearest.has(state.queues[q]![0]!.color));
      const from = useful.length && rng() < 0.8 ? useful : options;
      state = dispatch(state, from[randomInt(rng, from.length)]!)!.state;
    }
    if (state.status === 'won') wins++;
  }
  return wins / plays;
}
