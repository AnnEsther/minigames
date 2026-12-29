import { describe, expect, it } from 'vitest';
import { countColors, replayWins } from '../src/games/sugar-trail/core/generator';
import { QUEUE_COUNT } from '../src/games/sugar-trail/core/types';
import { levelRevision, packLevel, unpackLevel, type PackedLevel } from '../src/games/sugar-trail/levels/format';
import data from '../src/games/sugar-trail/levels/levels.json';
import { openLevels } from '../src/games/sugar-trail/progress';

const levels = data as unknown as PackedLevel[];

describe('built-in levels', () => {
  it('has 20 with different ids', () => {
    expect(new Set(levels.map((l) => l.id)).size).toBe(20);
    expect(levels).toHaveLength(20);
  });

  it('makes every picture bigger than the one before', () => {
    levels.forEach((l, i) => i && expect(l.w).toBeGreaterThan(levels[i - 1]!.w));
  });

  it.each(levels.map((l) => [l.name, l] as const))('%s can be won', (_, packed) => {
    const level = unpackLevel(packed);
    const ants = new Map<number, number>();
    for (const b of level.queues.flat()) ants.set(b.color, (ants.get(b.color) ?? 0) + b.ants);
    expect(Number.isInteger(level.h)).toBe(true);
    expect(level.queues).toHaveLength(QUEUE_COUNT);
    expect(ants).toEqual(countColors(level.cells));
    expect(level.palette).toHaveLength(ants.size);
    expect(ants.size).toBeLessThanOrEqual(10);
    expect(replayWins(level)).toBe(true);
    expect(packLevel(level, packed.winRate)).toEqual(packed);
  });

  it('gives changed levels a new revision', () => {
    const [a] = levels as [PackedLevel];
    expect(levelRevision({ ...a, name: 'Renamed' })).toBe(levelRevision(a));
    expect(levelRevision({ ...a, slots: 4 })).not.toBe(levelRevision(a));
  });
});

describe('unlocking', () => {
  it('keeps three uncleared levels open', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect([...openLevels(ids, new Set())]).toEqual(['a', 'b', 'c']);
    expect([...openLevels(ids, new Set(['b', 'c']))]).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
