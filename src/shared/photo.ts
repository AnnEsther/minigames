import { button, element } from './dom';
import { BLANK, gridFor, pickColors, shrink, type Grid } from './pixelate';

export interface Range { min: number; max: number; start: number }

/** What a game makes out of a photo. */
export interface PhotoMaker {
  heading: string;
  resolution: Range;
  colors: Range;
  /** How different two colors must be; see pickColors. */
  difference?: number;
  /** Last changes before the picture is shown. */
  prepare?(grid: Grid): Grid;
  draw(canvas: HTMLCanvasElement, grid: Grid): void;
  /** Such as "200 gems to place". */
  describe(count: number): string;
  /** What is kept on the device. */
  privacy: string;
  /** Shown on the button while `create` runs. */
  busy: string;
  /** Saves the picture and opens it. Throw a PhotoProblem to tell the player what to change. */
  create(grid: Grid, name: string, stop: AbortSignal): Promise<void>;
}

/** A problem the player can fix, in words meant for them. */
export class PhotoProblem extends Error {}

/** Long side of the working copy. Plenty for the finest grid, and light enough for a phone. */
const WORKING = 768;

async function readPicture(file: File, longest: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || longest, height = image.naturalHeight || longest;
    const scale = Math.min(1, longest / Math.max(width, height));
    const canvas = element('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lets the player pick a picture, scaled down to `longest` pixels. Must be called from a click. */
export function pickPicture(host: HTMLElement, longest: number, use: (picture: HTMLCanvasElement, name: string) => void): void {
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
    const source = await readPicture(file, longest).catch(() => null);
    if (!host.isConnected) return;
    if (source) use(source, file.name.replace(/\.[^.]*$/, '').slice(0, 40) || 'My picture');
    else {
      const dialog = element('dialog', 'dialog');
      const again = button('Choose another', () => { dialog.close(); pickPicture(host, longest, use); }, 'button primary');
      const actions = element('div', 'actions');
      actions.append(again, button('Cancel', () => dialog.close()));
      dialog.append(element('h2', '', "That picture didn't open"), element('p', '', 'This browser can\'t read that type of file. A JPG or PNG will work.'), actions);
      show(host, dialog);
    }
  });
  input.click();
}

const choosePicture = (host: HTMLElement, maker: PhotoMaker): void => pickPicture(host, WORKING, (canvas, name) =>
  setUp(host, maker, canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height), name));

export function show(host: HTMLElement, dialog: HTMLDialogElement): void {
  dialog.addEventListener('close', () => dialog.remove());
  host.append(dialog);
  dialog.showModal();
}

export function slider(label: string, { min, max, start }: Range, onInput: () => void): { row: HTMLElement; input: HTMLInputElement; note: HTMLElement } {
  const row = element('label', 'photo-slider');
  const input = element('input');
  Object.assign(input, { type: 'range', min: String(min), max: String(max), value: String(start) });
  input.addEventListener('input', onInput);
  const note = element('output');
  const text = element('span', '', label);
  text.append(note);
  row.append(text, input);
  return { row, input, note };
}

/** Choose how fine the picture is, with the result shown, before starting. */
function setUp(host: HTMLElement, maker: PhotoMaker, source: ImageData, name: string): void {
  const dialog = element('dialog', 'dialog photo-dialog');
  const canvas = element('canvas');
  const total = element('p', 'photo-total');
  total.setAttribute('role', 'status');
  let grid: Grid;
  let frame = 0;
  let working: AbortController | null = null;
  const update = (): void => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      build();
    });
  };
  // Each step changes the size by the same share, so small pictures can still be set precisely.
  const { min, max, start: first } = maker.resolution;
  const STEPS = 200;
  const size = slider('Resolution', { min: 0, max: STEPS, start: Math.round((STEPS * Math.log(first / min)) / Math.log(max / min)) }, update);
  const longest = (): number => Math.round(min * (max / min) ** (Number(size.input.value) / STEPS));
  const shades = slider('Colors', maker.colors, update);
  const title = element('input', 'photo-name');
  Object.assign(title, { type: 'text', maxLength: 40, value: name });
  title.setAttribute('aria-label', 'Name');

  function build(): void {
    const { w, h } = gridFor(source.width, source.height, longest());
    grid = { w, h, ...pickColors(shrink(source.data, source.width, source.height, w, h), Number(shades.input.value), maker.difference) };
    grid = maker.prepare?.(grid) ?? grid;
    const count = grid.cells.filter((c) => c !== BLANK).length;
    size.note.textContent = `${w} × ${h}`;
    shades.note.textContent = String(grid.colors.length);
    total.textContent = count ? maker.describe(count) : 'This picture is empty. Choose another.';
    start.disabled = !count;
    maker.draw(canvas, grid);
  }

  const start = button('Start', async () => {
    working = new AbortController();
    const { signal } = working;
    const inputs = [start, size.input, shades.input, title];
    inputs.forEach((i) => (i.disabled = true));
    start.textContent = maker.busy;
    try {
      await maker.create(grid, title.value.trim() || 'My picture', signal);
      if (!signal.aborted) dialog.close();
    } catch (error) {
      if (signal.aborted) return;
      total.textContent = error instanceof PhotoProblem ? error.message : 'Something went wrong. Please try again.';
      if (!(error instanceof PhotoProblem)) console.error(error);
      inputs.forEach((i) => (i.disabled = false));
      start.textContent = 'Start';
    }
  }, 'button primary');
  dialog.addEventListener('close', () => working?.abort());
  const actions = element('div', 'actions');
  actions.append(start, button('Choose another', () => { dialog.close(); choosePicture(host, maker); }), button('Cancel', () => dialog.close()));
  dialog.append(element('h2', '', maker.heading), canvas, total, size.row, shades.row, title, element('p', 'photo-private', maker.privacy), actions);
  build();
  show(host, dialog);
}

/** The first card in a list of pictures, for adding one of your own. */
export const photoCard = (host: HTMLElement, maker: PhotoMaker, note: string): HTMLLIElement => addCard(() => choosePicture(host, maker), note);

export function addCard(choose: () => void, note: string): HTMLLIElement {
  const card = button('', choose, 'picture-card photo-add');
  card.append(element('span', 'photo-plus', '+'), element('strong', '', 'Use my own picture'), element('small', '', note));
  const item = element('li');
  item.append(card);
  return item;
}
