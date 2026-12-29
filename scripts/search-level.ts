import { generateLevel, measureWinRate } from '../src/games/sugar-trail/core/generator';
import type { Level } from '../src/games/sugar-trail/core/types';
import { packLevel, type PackedLevel } from '../src/games/sugar-trail/levels/format';
import { pictures } from './pictures';

export const pictureIds = pictures.map((p) => p.id);

/** Try many deals of one picture and keep the one whose difficulty is closest to the target. */
export function searchLevel(index: number): PackedLevel {
  const picture = pictures[index]!;
  // Win rates to aim for: certain on the first picture, falling to about one in four on the last.
  const target = 1 - 0.75 * (index / (pictures.length - 1));
  const cubes = picture.cells.filter((c) => c >= 0).length;
  let best: { level: Level; rate: number } | null = null;
  for (let seed = 1; seed <= 60; seed++) {
    const boxSize = Math.round(Math.sqrt(cubes) * (0.55 + (seed % 3) * 0.12));
    const level = generateLevel(picture, { seed, boxSize, trickiness: index < 3 ? 0.1 : [0.4, 0.7, 1][seed % 3 === 0 ? 2 : seed % 2]! });
    const quick = measureWinRate(level, 12, seed);
    if (best && Math.abs(quick - target) > Math.abs(best.rate - target) + 0.1) continue;
    const rate = measureWinRate(level, 60, seed + 1000);
    if (!best || Math.abs(rate - target) < Math.abs(best.rate - target)) best = { level, rate };
    if (Math.abs(best.rate - target) < 0.02) break;
  }
  return packLevel(best!.level, Math.round(measureWinRate(best!.level, 200, 77) * 100) / 100);
}
