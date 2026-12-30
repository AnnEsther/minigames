import { describe, expect, it } from 'vitest';
import { Kit, SYMBOLS, UNMARKED, type Picture } from '../src/games/crystal-pictures/core/kit';
import { gridFor, pickColors, shrink } from '../src/shared/pixelate';
import { best, score, starText, timeGoal } from '../src/games/crystal-pictures/core/score';
import { pullOnScreen, TrayLean } from '../src/games/crystal-pictures/core/tilt';
import { formatTime } from '../src/shared/clock';
import { GROOVE_STEP, Tray, TRAY_HEIGHT, TRAY_WIDTH } from '../src/games/crystal-pictures/core/tray';
import { pictures } from '../src/games/crystal-pictures/pictures';
import { packGems, pictureRevision, unpackGems } from '../src/games/crystal-pictures/progress';
import { GifMaker } from '../src/games/crystal-pictures/gif/encode';
import { lampAt } from '../src/games/crystal-pictures/gif/lamp';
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

describe('tilting', () => {
  it('pulls towards the lower edge of the screen, whichever way up the device is', () => {
    const near = (a: { x: number; y: number }, x: number, y: number) => { expect(a.x).toBeCloseTo(x); expect(a.y).toBeCloseTo(y); };
    near(pullOnScreen(0, 0), 0, 0);
    near(pullOnScreen(0, 30), 0.5, 0);
    near(pullOnScreen(30, 0), 0, 0.5);
    // Turned a quarter to the left, its right edge is up: the device's bottom edge is now the screen's right.
    near(pullOnScreen(30, 0, 90), 0.5, 0);
    near(pullOnScreen(0, -30, 90), 0, 0.5);
    near(pullOnScreen(0, 30, 270), 0, 0.5);
  });

  it('slides gems across the tray however the phone is held', () => {
    const middle = (tray: Tray, k: 'x' | 'y') => tray.gems.reduce((a, g) => a + g[k], 0) / tray.gems.length;
    for (const held of [10, 45, 70]) {
      const tray = new Tray(createRng(4)), lean = new TrayLean();
      let time = 0, moving = false;
      const hold = (beta: number, gamma: number, seconds: number) => {
        for (let i = 0; i < seconds * 60; i++) {
          tray.pull = lean.update(pullOnScreen(beta, gamma), (time += 1000 / 60));
          moving = tray.step(1 / 60);
        }
      };
      tray.pour(40);
      hold(held, 0, 4);
      tray.shake();
      hold(held, 20, 3);
      expect(middle(tray, 'x'), `held at ${held}`).toBeGreaterThan(8);
      hold(held, -20, 3);
      expect(middle(tray, 'x'), `held at ${held}`).toBeLessThan(5);
      // Tipping it further up rolls gems over the ridges to the bottom; held there, they come to rest.
      hold(held + 20, 0, 2);
      expect(middle(tray, 'y'), `held at ${held}`).toBeGreaterThan(4);
      hold(held + 20, 0, 12);
      expect(moving).toBe(false);
      for (const a of tray.gems) for (const b of tray.gems) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.8);
    }
  });

  it('ignores a slight lean', () => {
    const tray = new Tray(createRng(1));
    tray.putBack(5, GROOVE_STEP / 2);
    tray.pull = { x: 0.09, y: 0.3 };
    for (let i = 0; i < 60; i++) tray.step(1 / 60);
    expect(tray.gems[0]!.x).toBeCloseTo(5);
  });
});

describe('stars', () => {
  it('gives one each for finishing, accuracy and time', () => {
    expect(timeGoal(200)).toBe(600);
    expect(score(200, 0, 600)).toEqual({ seconds: 600, accuracy: 100, stars: 3 });
    expect(score(200, 1, 601)).toEqual({ seconds: 601, accuracy: 99, stars: 2 });
    expect(score(200, 11, 10)).toMatchObject({ accuracy: 94, stars: 2 });
    expect(score(200, 200, 9999)).toMatchObject({ accuracy: 50, stars: 1 });
    expect([1, 2, 3].map(starText)).toEqual(['★☆☆', '★★☆', '★★★']);
  });

  it('keeps the best of every try', () => {
    const slow = score(200, 0, 900), hasty = score(200, 90, 300);
    expect(best(undefined, slow)).toEqual(slow);
    expect(best(slow, hasty)).toEqual({ seconds: 300, accuracy: 100, stars: 2 });
  });

  it('shows times the usual way', () => {
    expect([0, 9.9, 75, 3700].map(formatTime)).toEqual(['0:00', '0:09', '1:15', '1:01:40']);
  });
});

describe('own pictures', () => {
  const image = (w: number, h: number, at: (x: number, y: number) => number[]) =>
    Uint8ClampedArray.from(Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))).flat());

  it('keeps the shape of the photo', () => {
    expect(gridFor(3000, 4000, 40)).toEqual({ w: 30, h: 40 });
    expect(gridFor(400, 100, 40)).toEqual({ w: 40, h: 10 });
    expect(gridFor(4000, 100, 40)).toEqual({ w: 40, h: 6 });
  });

  it('averages each spot and leaves see-through ones out', () => {
    const small = shrink(image(4, 2, (x) => (x < 2 ? [x * 200, 0, 0, 255] : [9, 9, 9, 0])), 4, 2, 2, 1);
    expect([...small]).toEqual([100, 0, 0, 255, 0, 0, 0, 0]);
    expect(pickColors(small, 5).cells).toEqual([0, UNMARKED]);
  });

  it('finds the real colors, most used first, and never more than there are', () => {
    const { colors, cells } = pickColors(image(6, 6, (x, y) => (y < 4 ? [200, 30, 40, 255] : x < 5 ? [30, 60, 180, 255] : [250, 220, 60, 255])), 12);
    expect(colors.map((c) => c.hex)).toEqual(['#c81e28', '#1e3cb4', '#fadc3c']);
    expect(cells[0]).toBe(0);
    expect(cells[35]).toBe(2);
  });

  it('gives every color a use, a symbol and its own name, the same way each time', () => {
    const random = createRng(9);
    const noise = image(60, 72, () => [random() * 255, random() * 255, random() * 255, 255]);
    const { colors, cells } = pickColors(noise, SYMBOLS.length);
    expect(colors).toHaveLength(SYMBOLS.length);
    expect(new Set(colors.map((c) => c.name)).size).toBe(colors.length);
    expect(new Set(cells).size).toBe(colors.length);
    expect(new Set(SYMBOLS).size).toBe(SYMBOLS.length);
    expect(pickColors(noise, SYMBOLS.length)).toEqual({ colors, cells });
  });

  it('copes with an empty image', () => {
    expect(pickColors(new Uint8ClampedArray(16), 5)).toEqual({ colors: [], cells: Array(4).fill(UNMARKED) });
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

describe('the shimmer GIF', () => {
  it('takes the lamp to each corner in turn and back to the start', () => {
    const at = [0, 0.25, 0.5, 0.75, 1].map((s) => lampAt(s)).map(({ x, y }) => `${x},${y}`);
    expect(at).toEqual(['-1,-1', '1,-1', '1,1', '-1,1', '-1,-1']);
    for (let i = 0; i < 48; i++) {
      const a = lampAt(i / 48), b = lampAt((i + 1) / 48);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.25);
      // Always along an edge, never across the middle.
      expect(Math.max(Math.abs(a.x), Math.abs(a.y))).toBe(1);
    }
  });

  it('writes an endlessly looping file and leaves out what did not change', () => {
    const frame = (red: number) => Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i % 4 ? (i * 7) % 256 : red));
    const sizeWith = (reds: number[]) => {
      const maker = new GifMaker(64, 64, 80, frame(10));
      reds.forEach((r) => maker.add(frame(r)));
      return maker.finish();
    };
    const one = sizeWith([10]), three = sizeWith([10, 10, 10]);
    const text = String.fromCharCode(...three);
    expect(text.startsWith('GIF89a')).toBe(true);
    expect(text).toContain('NETSCAPE2.0');
    expect(text.split('\x21\xf9\x04').length - 1).toBe(3);
    expect((three.length - one.length) / 2).toBeLessThan(200);
  });
});
