import { countColors, generateLevel, measureWinRate } from '../core/generator';
import { SLOT_COUNT, type Level, type Picture } from '../core/types';
import { packLevel, type PackedLevel } from './format';

/** Share of careless games to aim for: it takes some thought, but not many restarts. */
const TARGET = 0.6;

/**
 * Turns the player's picture into a level that can be won, trying different deals until `time` milliseconds
 * have passed and keeping the one closest to the wanted difficulty. Null if no deal could be won.
 *
 * Areas in photos mostly run to the edge, where ants reach them at once, so with the usual number of slots
 * nothing could go wrong. Fewer slots bring back some of the puzzle.
 */
export function buildLevel(picture: Picture, time: number, now: () => number = () => performance.now()): PackedLevel | null {
  const cubes = [...countColors(picture.cells).values()].reduce((a, b) => a + b, 0);
  const end = now() + time;
  let best: { level: Level; rate: number } | null = null;
  for (let seed = 1; seed <= 60 && (!best || now() < end); seed++) {
    // The first is an ordinary, easygoing deal: a slow phone may not get any further.
    const [size, trickiness, slots] = seed === 1 ? [0.6, 0.2, SLOT_COUNT] : [[0.4, 0.6, 1][seed % 3]!, seed % 2 ? 1 : 0.6, seed % 4 ? 3 : 4];
    let level: Level;
    try {
      level = generateLevel(picture, { seed, boxSize: Math.max(3, Math.round(Math.sqrt(cubes) * size)), trickiness, slots, attempts: 6 });
    } catch {
      continue;
    }
    const rate = measureWinRate(level, 10, seed);
    if (!best || Math.abs(rate - TARGET) < Math.abs(best.rate - TARGET)) best = { level, rate };
    if (Math.abs(best.rate - TARGET) <= 0.1) break;
  }
  return best && packLevel(best.level, best.rate);
}
