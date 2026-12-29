import { button, element } from '../../shared/dom';
import { keepStorage } from '../../shared/storage';
import { UNMARKED, type Picture } from './core/kit';
import { gridFor, MAX_COLORS, pickColors, shrink } from './core/pixelate';
import { drawGems } from './kit-list';
import type { Progress } from './progress';

/** Long side of the working copy. Plenty for the finest grid, and light enough for a phone. */
const WORKING = 768;

async function readPicture(file: File): Promise<ImageData> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || WORKING, height = image.naturalHeight || WORKING;
    const scale = Math.min(1, WORKING / Math.max(width, height));
    const canvas = element('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    return c.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lets the player pick a picture. Must be called from a click. */
export function choosePicture(host: HTMLElement, progress: Progress, open: (id: string) => void): void {
  const input = element('input');
  input.type = 'file';
  input.accept = 'image/*';
  // Some browsers forget a file field that isn't on the page.
  input.hidden = true;
  host.append(input);
  input.addEventListener('cancel', () => input.remove());
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    const source = await readPicture(file).catch(() => null);
    if (!host.isConnected) return;
    if (source) setUp(host, progress, source, file.name.replace(/\.[^.]*$/, '').slice(0, 40), open);
    else {
      const dialog = element('dialog', 'dialog');
      const again = button('Choose another', () => { dialog.close(); choosePicture(host, progress, open); }, 'button primary');
      const actions = element('div', 'actions');
      actions.append(again, button('Cancel', () => dialog.close()));
      dialog.append(element('h2', '', "That picture didn't open"), element('p', '', 'This browser can\'t read that type of file. A JPG or PNG will work.'), actions);
      show(host, dialog);
    }
  });
  input.click();
}

function show(host: HTMLElement, dialog: HTMLDialogElement): void {
  dialog.addEventListener('close', () => dialog.remove());
  host.append(dialog);
  dialog.showModal();
}

function slider(label: string, min: number, max: number, value: number, onInput: () => void): { row: HTMLElement; input: HTMLInputElement; note: HTMLElement } {
  const row = element('label', 'cp-slider');
  const input = element('input');
  Object.assign(input, { type: 'range', min: String(min), max: String(max), value: String(value) });
  input.addEventListener('input', onInput);
  const note = element('output');
  const text = element('span', '', label);
  text.append(note);
  row.append(text, input);
  return { row, input, note };
}

/** Choose how fine the picture is, with the result shown as gems, before starting. */
function setUp(host: HTMLElement, progress: Progress, source: ImageData, name: string, open: (id: string) => void): void {
  const dialog = element('dialog', 'dialog cp-photo');
  const canvas = element('canvas');
  const total = element('p', 'cp-total');
  total.setAttribute('role', 'status');
  let picture: Picture;
  let frame = 0;
  const update = (): void => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      build();
    });
  };
  const size = slider('Resolution', 16, 72, 40, update);
  const shades = slider('Colors', 3, MAX_COLORS, 14, update);
  const title = element('input', 'cp-name');
  Object.assign(title, { type: 'text', maxLength: 40, value: name || 'My picture' });
  title.setAttribute('aria-label', 'Name');

  function build(): void {
    const { w, h } = gridFor(source.width, source.height, Number(size.input.value));
    const { colors, cells } = pickColors(shrink(source.data, source.width, source.height, w, h), Number(shades.input.value));
    picture = { id: `my-${Date.now().toString(36)}`, name: '', w, h, paper: '#f4f1ea', colors, cells };
    const gems = cells.filter((c) => c !== UNMARKED).length;
    size.note.textContent = `${w} × ${h}`;
    shades.note.textContent = String(colors.length);
    total.textContent = gems ? `${gems.toLocaleString()} gems to place` : 'This picture is empty. Choose another.';
    start.disabled = !gems;
    drawGems(canvas, picture);
  }

  const start = button('Start', async () => {
    start.disabled = true;
    picture.name = title.value.trim() || 'My picture';
    await progress.addPicture(picture);
    keepStorage();
    dialog.close();
    open(picture.id);
  }, 'button primary');
  const actions = element('div', 'actions');
  actions.append(start, button('Choose another', () => { dialog.close(); choosePicture(host, progress, open); }), button('Cancel', () => dialog.close()));
  dialog.append(element('h2', '', 'Your picture in gems'), canvas, total, size.row, shades.row, title, element('p', 'cp-private', 'Your photo stays on this device. Only the gem pattern is saved.'), actions);
  build();
  show(host, dialog);
}
