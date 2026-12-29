import { describe, expect, it } from 'vitest';
import { countColors, generateLevel, replayWins } from '../src/games/sugar-trail/core/generator';
import { createRng, randomInt } from '../src/games/sugar-trail/core/rng';
import { EMPTY, QUEUE_COUNT, type Picture } from '../src/games/sugar-trail/core/types';

function randomPicture(seed: number): Picture {
  const rng = createRng(seed);
  const w = 6 + randomInt(rng, 13), h = 6 + randomInt(rng, 13), colors = 2 + randomInt(rng, 7);
  const blob = 1 + randomInt(rng, 4);
  const map = new Map<string, number>();
  const cells = Array.from({ length: w * h }, (_, i) => {
    const key = `${Math.floor((i % w) / blob)},${Math.floor(Math.floor(i / w) / blob)}`;
    if (!map.has(key)) map.set(key, rng() < 0.1 ? EMPTY : randomInt(rng, colors));
    return map.get(key)!;
  });
  cells[0] = 0;
  return { id: `r${seed}`, name: `r${seed}`, w, h, palette: [], cells };
}

describe('level generator', () => {
  it('makes 300 random pictures winnable, with ants matching cubes', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const picture = randomPicture(seed);
      const level = generateLevel(picture, { seed, boxSize: 5 + (seed % 16), trickiness: (seed % 5) / 5 });
      const ants = new Map<number, number>();
      for (const b of level.queues.flat()) ants.set(b.color, (ants.get(b.color) ?? 0) + b.ants);
      expect(ants, picture.id).toEqual(countColors(picture.cells));
      expect(level.queues).toHaveLength(QUEUE_COUNT);
      expect(replayWins(level), picture.id).toBe(true);
    }
  }, 60_000);

  it('gives the same level for the same seed', () => {
    const p = randomPicture(5);
    expect(generateLevel(p, { seed: 9, boxSize: 10 })).toEqual(generateLevel(p, { seed: 9, boxSize: 10 }));
  });
});
