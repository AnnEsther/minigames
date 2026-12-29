import { describe, expect, it } from 'vitest';
import { Kit, SYMBOLS, UNMARKED, type Picture } from '../src/games/crystal-pictures/core/kit';
import { GROOVE_STEP, Tray, TRAY_HEIGHT, TRAY_WIDTH } from '../src/games/crystal-pictures/core/tray';
import { pictures } from '../src/games/crystal-pictures/pictures';
import { packGems, pictureRevision, unpackGems } from '../src/games/crystal-pictures/progress';
import { createRng } from '../src/shared/rng';

const small: Picture = {
  id: 's', name: 's', w: 3, h: 2, paper: '#fff', colors: [{ name: 'red', hex: '#f00' }, { name: 'blue', hex: '#00f' }],
  cells: [0, 0, UNMARKED, 1, 1, 0],
};

describe('sticking gems on', () => {
  it('finds the marked spot under the pen', () => {
    const kit = new Kit(small);
    expect(kit.spotAt(1.9, 0.1)).toBe(1);
    expect(kit.spotAt(2.5, 0.5)).toBe(-1);
    expect(kit.spotAt(-0.1, 0)).toBe(-1);
    expect(kit.spotAt(0, 2)).toBe(-1);
  });

  it('lets a wrong gem stick until it is lifted off', () => {
    const kit = new Kit(small);
    for (const [spot, color] of [[0, 0], [1, 1], [3, 1], [4, 1], [5, 0]] as const) expect(kit.place(spot, color)).toBe(true);
    expect(kit.isFull).toBe(true);
    expect(kit.isDone).toBe(false);
    expect(kit.mistakes()).toEqual([1]);
    expect(kit.missing(0)).toEqual([1]);
    expect(kit.place(1, 0)).toBe(false);
    expect(kit.lift(1)?.color).toBe(1);
    expect(kit.place(1, 0)).toBe(true);
    expect(kit.isDone).toBe(true);
  });

  it('refuses unmarked spots and keeps gems inside their spot', () => {
    const kit = new Kit(small);
    expect(kit.place(2, 0)).toBe(false);
    kit.place(0, 0, 9, -9);
    expect(Math.abs(kit.gems[0]!.dx)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(kit.gems[0]!.dy)).toBeLessThanOrEqual(0.1);
  });

  it('comes back from saving as it was', () => {
    const kit = new Kit(small);
    kit.place(0, 1, 0.25, -0.5, 1.5);
    kit.place(5, 0);
    expect(new Kit(small, unpackGems(JSON.parse(JSON.stringify(packGems(kit))))).gems).toEqual(kit.gems);
    expect(pictureRevision(small)).not.toBe(pictureRevision({ ...small, cells: [1, ...small.cells.slice(1)] }));
  });
});

describe('the tray', () => {
  const settled = (seed: number, count = 40) => {
    const tray = new Tray(createRng(seed));
    tray.pour(count);
    let steps = 0;
    while (tray.step(1 / 60) && steps < 900) steps++;
    return { tray, steps };
  };

  it('settles into the grooves without gems lying on each other', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { tray, steps } = settled(seed);
      expect(steps, `seed ${seed}`).toBeLessThan(400);
      for (const a of tray.gems) {
        expect(a.x).toBeGreaterThanOrEqual(0.5);
        expect(a.x).toBeLessThanOrEqual(TRAY_WIDTH - 0.5);
        expect(a.y).toBeLessThanOrEqual(TRAY_HEIGHT - 0.5);
        for (const b of tray.gems) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y), `seed ${seed}`).toBeGreaterThan(0.8);
      }
    }
  });

  it('only gives up gems lying face up, and shaking turns the rest over', () => {
    const { tray } = settled(3);
    const down = tray.gems.filter((g) => !g.targetUp).length;
    expect(down).toBeGreaterThan(0);
    for (let i = 0; i < 12; i++) {
      tray.shake();
      for (let s = 0; s < 200; s++) tray.step(1 / 60);
    }
    expect(tray.gems.filter((g) => !g.targetUp)).toHaveLength(0);
    const one = new Tray(createRng(1));
    one.putBack(5, GROOVE_STEP / 2);
    one.gems[0]!.up = one.gems[0]!.targetUp = 0;
    expect(one.under(5, GROOVE_STEP / 2, 1)).toEqual([]);
  });

  it('gives the wide pen neighbours from one groove', () => {
    const tray = new Tray(createRng(1));
    for (const x of [4, 5, 6, 9]) tray.putBack(x, GROOVE_STEP / 2);
    tray.putBack(5, GROOVE_STEP * 1.5);
    expect(tray.under(5, 0.5, 3).map((g) => g.x).sort()).toEqual([4, 5, 6]);
  });
});

describe('the pictures', () => {
  it.each(pictures.map((p) => [p.name, p] as const))('%s has a symbol and a use for every color', (_, p) => {
    expect(p.cells).toHaveLength(p.w * p.h);
    expect(p.colors.length).toBeLessThanOrEqual(SYMBOLS.length);
    p.colors.forEach((c, i) => {
      expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.cells.filter((x) => x === i).length, c.name).toBeGreaterThan(0);
    });
  });
});
