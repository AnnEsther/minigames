import { describe, expect, it } from 'vitest';
import { toWav } from '../src/games/world-asleep/audio/bed';
import { EVENING, Hush } from '../src/games/world-asleep/core/hush';
import { PAINTED, Shuffle, THINGS } from '../src/games/world-asleep/core/things';
import { ANSWERS, COMPANY, STILL_AWAKE, WORDS } from '../src/games/world-asleep/core/words';
import { breathAt } from '../src/games/world-asleep/render/lake';
import { createRng } from '../src/shared/rng';

const MINUTE = 60;

describe('the reverse engagement engine', () => {
  it('only ever winds down while it is left alone', () => {
    const hush = new Hush();
    hush.touch();
    let before = hush.mood;
    for (let i = 0; i < 30 * MINUTE; i++) {
      hush.advance(1);
      const now = hush.mood;
      for (const key of ['light', 'motion', 'detail', 'sound'] as const) expect(now[key]).toBeLessThanOrEqual(before[key] + 1e-9);
      expect(now.gap).toBeGreaterThanOrEqual(before.gap);
      before = now;
    }
    expect(before).toMatchObject({ stage: 'dark', light: 0, detail: 0 });
  });

  it('never takes the world away from someone still playing', () => {
    const hush = new Hush();
    for (let i = 0; i < 90 * MINUTE; i++) {
      if (i % 15 === 0) hush.touch();
      hush.advance(1);
    }
    expect(hush.depth).toBeLessThanOrEqual(EVENING.passive);
    expect(hush.mood.light).toBeGreaterThan(0.4);
    expect(hush.mood.light).toBeLessThan(0.6);
  });

  it('treats one long gap like many short ones, as when a phone was locked', () => {
    const [a, b] = [new Hush(), new Hush()];
    a.advance(7 * MINUTE);
    for (let i = 0; i < 7 * MINUTE; i++) b.advance(1);
    expect(a.depth).toBeCloseTo(b.depth, 6);
    expect(a.idle).toBeCloseTo(b.idle, 6);
  });

  it('goes straight to sound when asked, and gives a dim light back', () => {
    const hush = new Hush();
    hush.rest();
    expect(hush.mood).toMatchObject({ stage: 'listening', light: 0 });
    hush.stir();
    expect(hush.mood.light).toBeCloseTo(0.5, 5);
    hush.touch();
    hush.advance(10);
    expect(hush.mood.light).toBeGreaterThan(0.4);
  });
});

describe('forgotten things', () => {
  const groupOf = (name: string) => Object.keys(THINGS).find((g) => THINGS[g]!.includes(name));

  it('has every painted thing in a group', () => {
    for (const name of PAINTED) expect(groupOf(name), name).toBeDefined();
  });

  it('never shows related things in a row, and none again too soon', () => {
    const everything = Object.values(THINGS).flat();
    for (const names of [PAINTED, everything]) {
      const shuffle = new Shuffle(createRng(4));
      const seen = Array.from({ length: 600 }, () => shuffle.next(names));
      seen.forEach((name, i) => {
        if (i) expect(groupOf(name)).not.toBe(groupOf(seen[i - 1]!));
        expect(seen.slice(Math.max(0, i - 10), i)).not.toContain(name);
      });
    }
  });
});

describe('what the world says', () => {
  it('has a place for every answer', () => {
    expect(ANSWERS).toHaveLength(6);
    for (const { place, company } of ANSWERS) expect(WORDS[place].length && COMPANY[company]).toBeTruthy();
  });

  it('never presses, counts or promises', () => {
    const all = [...Object.values(WORDS), ...Object.values(COMPANY), [STILL_AWAKE]].flat().join(' ');
    expect(all).not.toMatch(/\bshould\b|\bmust\b|\btry\b|asleep by|hurry|score|minutes?|cure|guarantee|well done|hold your breath/i);
  });
});

describe('breath and sound', () => {
  it('breathes smoothly, about six times a minute, longer out than in', () => {
    let last = breathAt(0), rising = 0, breaths = 0;
    for (let t = 0.1; t <= 60; t += 0.1) {
      const now = breathAt(t);
      expect(Math.abs(now - last)).toBeLessThan(0.06);
      if (now > last) rising++;
      if (last < 0.5 && now >= 0.5) breaths++;
      last = now;
    }
    expect(breaths).toBe(6);
    expect(rising).toBeLessThan(300);
  });

  it('packs sound as a normal audio file', () => {
    const file = new DataView(toWav(new Float32Array([0, 0.5, -2]), new Float32Array([0, 1, 0]), 22050));
    expect(file.byteLength).toBe(44 + 12);
    expect(file.getUint32(24, true)).toBe(22050);
    expect([file.getInt16(48, true), file.getInt16(50, true), file.getInt16(52, true)]).toEqual([16384, 32767, -32767]);
  });
});
