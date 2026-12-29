import { PhotoProblem, type PhotoMaker } from '../../shared/photo';
import { BLANK, tidy, type Grid } from '../../shared/pixelate';
import { keepStorage } from '../../shared/storage';
import type { Picture } from './core/types';
import type { PackedLevel } from './levels/format';
import type { Progress } from './progress';

/** One digit per cube is all the level format has room for. */
const MAX_COLORS = 10;

function build(picture: Picture, stop: AbortSignal): Promise<PackedLevel | null> {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./levels/build-worker.ts', import.meta.url), { type: 'module' });
    const end = (): void => worker.terminate();
    stop.addEventListener('abort', () => { end(); fail(new Error('Stopped')); });
    worker.addEventListener('message', (e: MessageEvent<PackedLevel | null>) => { end(); done(e.data); });
    worker.addEventListener('error', (e) => { end(); fail(new Error(e.message)); });
    worker.postMessage(picture);
  });
}

function draw(canvas: HTMLCanvasElement, { w, h, colors, cells }: Grid): void {
  const unit = 12;
  canvas.width = w * unit;
  canvas.height = h * unit;
  const c = canvas.getContext('2d')!;
  cells.forEach((color, i) => {
    if (color === BLANK) return;
    const x = (i % w) * unit, y = Math.floor(i / w) * unit;
    c.fillStyle = colors[color]!.hex;
    c.fillRect(x, y, unit, unit);
    // Edges, so it reads as cubes.
    c.fillStyle = '#00000026';
    c.fillRect(x, y + unit - 2, unit, 2);
    c.fillRect(x + unit - 1, y, 1, unit);
  });
}

export const photoLevel = (progress: Progress, open: (id: string) => void): PhotoMaker => ({
  heading: 'Your picture in sugar',
  resolution: { min: 10, max: 100, start: 22 },
  colors: { min: 2, max: MAX_COLORS, start: 6 },
  // Ants and boxes must be easy to tell apart by color.
  difference: 0.07,
  prepare: (grid) => tidy(grid, 4),
  draw,
  describe: (count) => `${count.toLocaleString()} sugar cubes${count > 2500 ? '. Packing the ants can take a minute.' : ''}`,
  privacy: 'Your photo stays on this device. Only the sugar picture is saved.',
  busy: 'Packing the ants…',
  async create({ w, h, colors, cells }, name, stop) {
    const id = `my-${Date.now().toString(36)}`;
    const level = await build({ id, name, w, h, palette: colors.map((c) => c.hex), cells }, stop);
    if (!level) throw new PhotoProblem('No winnable level came out of this one. Try fewer colors or a lower resolution.');
    await progress.addLevel(level);
    keepStorage();
    if (!stop.aborted) open(id);
  },
});
