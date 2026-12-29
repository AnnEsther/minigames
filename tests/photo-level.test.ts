import { describe, expect, it } from 'vitest';
import { countColors, replayWins } from '../src/games/sugar-trail/core/generator';
import { buildLevel } from '../src/games/sugar-trail/levels/build';
import { packLevel, unpackLevel } from '../src/games/sugar-trail/levels/format';
import { BLANK, pickColors, tidy, type Grid } from '../src/shared/pixelate';
import { createRng } from '../src/shared/rng';

const grid = (rows: string[]): Grid => ({
  w: rows[0]!.length, h: rows.length, colors: [...'abc'].map((name) => ({ name, hex: '#000000' })),
  cells: rows.flatMap((r) => [...r].map((c) => (c === '.' ? BLANK : Number(c)))),
});

/** Soft shapes, shading and grain, roughly what a phone photo looks like once shrunk. */
export function fakePhoto(seed: number, w: number, h: number, colors: number): Grid {
  const random = createRng(seed);
  const spots = Array.from({ length: 7 }, () => ({ x: random() * w, y: random() * h, r: (0.1 + random() * 0.35) * w, c: [random() * 255, random() * 255, random() * 255] }));
  const back = [random() * 255, random() * 255, random() * 255];
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = Math.floor(i / w);
    const over = spots.filter((s) => Math.hypot(x - s.x, y - s.y) < s.r).at(-1)?.c ?? back;
    const light = 0.65 + (0.5 * (x + y)) / (w + h) + (random() - 0.5) * 0.25;
    over.forEach((v, c) => (pixels[i * 4 + c] = v * light));
    pixels[i * 4 + 3] = 255;
  }
  return tidy({ w, h, ...pickColors(pixels, colors, 0.075) }, 4);
}

describe('tidying a photo', () => {
  it('blends in stray spots but keeps areas and gaps', () => {
    const { cells, colors } = tidy(grid(['0000.', '0100.', '0000.', '22220', '22222']), 3);
    expect(cells).toEqual(grid(['0000.', '0000.', '0000.', '11111', '11111']).cells);
    expect(colors.map((c) => c.name)).toEqual(['a', 'c']);
  });

  it('keeps a picture whose colors are all rare', () => {
    expect(tidy(grid(['00', '11']), 50).colors).toHaveLength(2);
  });
});

describe('levels from photos', () => {
  it.each([[1, 10, 10, 2], [2, 22, 16, 6], [3, 16, 22, 6], [4, 36, 27, 10], [5, 27, 36, 10], [6, 36, 6, 8], [7, 22, 22, 10], [8, 36, 36, 10]])('photo %i, %i × %i with %i colors, can be won', (seed, w, h, count) => {
    const { colors, cells } = fakePhoto(seed, w, h, count);
    const packed = buildLevel({ id: 'my-1', name: 'x', w, h, palette: colors.map((c) => c.hex), cells }, 0)!;
    const level = unpackLevel(JSON.parse(JSON.stringify(packed)));
    expect(level.cells).toEqual(cells);
    expect(level.h).toBe(h);
    const ants = new Map<number, number>();
    for (const b of level.queues.flat()) ants.set(b.color, (ants.get(b.color) ?? 0) + b.ants);
    expect(ants).toEqual(countColors(cells));
    expect(replayWins(level)).toBe(true);
    expect(packLevel(level, packed.winRate)).toEqual(packed);
  }, 30_000);
});
