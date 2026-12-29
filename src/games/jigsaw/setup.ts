import { formatTime } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import { pickPicture, show, slider } from '../../shared/photo';
import { keepStorage } from '../../shared/storage';
import { Cut, planCut } from './core/cut';
import type { Progress } from './progress';
import { drawCuts } from './render/shapes';

const FEWEST = 12;
const MOST = 1000;
const STEPS = 100;
/** Long side of a kept photo, in pixels. */
const PHOTO = 2048;

export interface Choice {
  /** Missing for a photo that hasn't been saved yet. */
  id?: string;
  name: string;
  picture: HTMLCanvasElement;
  bests: Record<number, number>;
}

/** Choose the number of pieces, with the cut shown on the picture, before starting. */
export function openSetup(host: HTMLElement, progress: Progress, { id, name, picture, bests }: Choice, start: (id: string) => void): void {
  const dialog = element('dialog', 'dialog photo-dialog js-setup');
  const canvas = element('canvas');
  canvas.width = 720;
  const best = element('p', 'photo-total');
  best.setAttribute('role', 'status');
  const seed = Math.floor(Math.random() * 2 ** 31);
  const pieces = slider('Pieces', { min: 0, max: STEPS, start: Math.round((STEPS * Math.log(48 / FEWEST)) / Math.log(MOST / FEWEST)) }, update);
  const title = element('input', 'photo-name');
  Object.assign(title, { type: 'text', maxLength: 40, value: name });
  title.setAttribute('aria-label', 'Name');
  let cut: Cut;

  function update(): void {
    // Each step changes the number by the same share, so small puzzles can still be set precisely.
    const { cols, rows } = planCut(Math.round(FEWEST * (MOST / FEWEST) ** (Number(pieces.input.value) / STEPS)), picture.width / picture.height);
    cut = new Cut(cols, rows, seed, 4);
    const unit = Math.min(picture.width / cols, picture.height / rows);
    canvas.height = Math.round((canvas.width * rows) / cols);
    const c = canvas.getContext('2d')!;
    c.drawImage(picture, (picture.width - unit * cols) / 2, (picture.height - unit * rows) / 2, unit * cols, unit * rows, 0, 0, canvas.width, canvas.height);
    drawCuts(c, cut, canvas.width, canvas.height);
    pieces.note.textContent = `${cut.count} (${cols} × ${rows})`;
    const record = bests[cut.count];
    best.textContent = record === undefined ? '' : `Your best time: ${formatTime(record)}`;
  }

  const go = button('Start', async () => {
    go.disabled = true;
    let key = id;
    if (!key) {
      key = `my-${Date.now().toString(36)}`;
      const image = await new Promise<Blob | null>((done) => picture.toBlob(done, 'image/jpeg', 0.9));
      if (!image) {
        best.textContent = 'This picture could not be saved. Please try another.';
        go.disabled = false;
        return;
      }
      await progress.addPicture({ id: key, name: title.value.trim() || 'My picture', image });
      keepStorage();
    }
    await progress.save(key, { cols: cut.cols, rows: cut.rows, seed, groups: [], pile: [], seconds: 0, finished: false });
    dialog.close();
    start(key);
  }, 'button primary');
  const actions = element('div', 'actions');
  actions.append(go, ...(id ? [] : [button('Choose another', () => { dialog.close(); choosePhoto(host, progress, start); })]), button('Cancel', () => dialog.close()));
  dialog.append(element('h2', '', id ? name : 'Your picture as a puzzle'), canvas, best, pieces.row, ...(id ? [] : [title, element('p', 'photo-private', 'Your photo stays on this device.')]), actions);
  update();
  show(host, dialog);
}

export function choosePhoto(host: HTMLElement, progress: Progress, start: (id: string) => void): void {
  pickPicture(host, PHOTO, (picture, name) => openSetup(host, progress, { name, picture, bests: {} }, start));
}
