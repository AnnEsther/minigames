import { button, element } from '../../shared/dom';
import { show } from '../../shared/photo';
import type { GifRequest } from './gif/worker';
import type { Workbench } from './render/workbench';

/** One round of the lamp: 48 pictures, 80 milliseconds each, just under 4 seconds. */
const FRAMES = 48;
const DELAY = 80;
const LONGEST = 600;
/** Frames looked at to choose the colors, and how many of their pixels: one in every so many. */
const SAMPLES = 8;
const SKIP = 7;

/** Films the picture with a lamp moving from corner to corner. */
async function film(bench: Workbench, stop: AbortSignal, onProgress: (share: number) => void): Promise<Blob> {
  const worker = new Worker(new URL('./gif/worker.ts', import.meta.url), { type: 'module' });
  const ask = (request: GifRequest, send: ArrayBuffer): Promise<Uint8Array<ArrayBuffer> | null> => new Promise((resolve, reject) => {
    worker.onmessage = (e) => resolve(e.data);
    worker.onerror = (e) => reject(new Error(e.message));
    stop.addEventListener('abort', () => reject(stop.reason), { once: true });
    worker.postMessage(request, [send]);
  });
  try {
    const size = bench.shimmerSize(LONGEST);
    const perFrame = Math.floor((size.width * size.height) / SKIP);
    const sample = new Uint8ClampedArray(perFrame * SAMPLES * 4);
    for (let i = 0; i < SAMPLES; i++) {
      const pixels = bench.shimmerFrame(size, i / SAMPLES);
      for (let j = 0; j < perFrame; j++) sample.set(pixels.subarray(j * SKIP * 4, j * SKIP * 4 + 4), (i * perFrame + j) * 4);
    }
    await ask({ kind: 'start', ...size, delay: DELAY, sample }, sample.buffer);
    for (let i = 0; i < FRAMES; i++) {
      const pixels = bench.shimmerFrame(size, i / FRAMES);
      await ask({ kind: 'frame', pixels }, pixels.buffer);
      onProgress((i + 1) / FRAMES);
    }
    const bytes = await ask({ kind: 'finish' }, new ArrayBuffer(0));
    return new Blob([bytes!], { type: 'image/gif' });
  } finally {
    worker.terminate();
  }
}

function download(url: string, name: string): void {
  const link = element('a');
  Object.assign(link, { href: url, download: name });
  link.click();
}

/** Makes the GIF, shows it, and offers to save it. */
export function openShimmer(host: HTMLElement, bench: Workbench, name: string): void {
  const dialog = element('dialog', 'dialog photo-dialog');
  const stage = element('div', 'cp-shimmer');
  const bar = element('progress');
  bar.setAttribute('aria-label', 'Making the GIF');
  stage.append(bar);
  const note = element('p', '', 'Moving a lamp around your picture…');
  note.setAttribute('role', 'status');
  const actions = element('div', 'actions');
  const closing = new AbortController();
  let url = '';
  const cancel = button('Cancel', () => dialog.close());
  actions.append(cancel);
  dialog.append(element('h2', '', 'Shimmer GIF'), stage, note, actions);
  dialog.addEventListener('close', () => {
    closing.abort();
    // A download may still be reading it.
    if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  show(host, dialog);

  const ready = (blob: Blob): void => {
    url = URL.createObjectURL(blob);
    const image = element('img');
    Object.assign(image, { src: url, alt: `${name}, with a light moving around it` });
    stage.replaceChildren(image);
    const file = new File([blob], `${name.replace(/[\\/:*?"<>|.]+/g, ' ').trim() || 'Crystal picture'}.gif`, { type: 'image/gif' });
    const save = button('Save GIF', () => download(url, file.name));
    // Web pages can't write to Photos themselves; the phone's own share sheet can.
    const canShare = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });
    const share = button('Save to Photos or share', () => void navigator.share({ files: [file] }).catch((error: Error) => {
      if (error.name !== 'AbortError') note.textContent = "Sharing didn't work here. Use Save as a file instead.";
    }));
    if (canShare) save.textContent = 'Save as a file';
    (canShare ? share : save).classList.add('primary');
    cancel.textContent = 'Done';
    note.textContent = canShare ? 'In the list that opens, choose Save Image or your photos app.' : `${(blob.size / 1e6).toFixed(1)} MB`;
    actions.replaceChildren(...(canShare ? [share] : []), save, cancel);
  };

  film(bench, closing.signal, (share) => (bar.value = share)).then((blob) => {
    if (!closing.signal.aborted) ready(blob);
  }).catch((error: unknown) => {
    if (closing.signal.aborted) return;
    console.error(error);
    bar.remove();
    note.textContent = "The GIF couldn't be made. Please try again.";
    cancel.textContent = 'Close';
  });
}
