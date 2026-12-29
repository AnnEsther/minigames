import type { PhotoMaker } from '../../shared/photo';
import { keepStorage } from '../../shared/storage';
import { SYMBOLS } from './core/kit';
import { drawGems } from './kit-list';
import type { Progress } from './progress';

const PAPER = '#f4f1ea';

export const photoKit = (progress: Progress, open: (id: string) => void): PhotoMaker => ({
  heading: 'Your picture in gems',
  resolution: { min: 16, max: 200, start: 40 },
  colors: { min: 3, max: SYMBOLS.length, start: 14 },
  draw: (canvas, grid) => drawGems(canvas, { id: '', name: '', paper: PAPER, ...grid }),
  describe: (count) => `${count.toLocaleString()} gems to place`,
  privacy: 'Your photo stays on this device. Only the gem pattern is saved.',
  busy: 'Saving…',
  async create(grid, name) {
    const id = `my-${Date.now().toString(36)}`;
    await progress.addPicture({ id, name, paper: PAPER, ...grid });
    keepStorage();
    open(id);
  },
});
