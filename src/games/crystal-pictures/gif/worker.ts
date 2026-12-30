import { GifMaker } from './encode';

export type GifRequest =
  | { kind: 'start'; width: number; height: number; delay: number; sample: Uint8ClampedArray<ArrayBuffer> }
  | { kind: 'frame'; pixels: Uint8ClampedArray<ArrayBuffer> }
  | { kind: 'finish' };

/** Encoding is slow, so it runs here to keep the page responsive. Every request gets one answer; the last one is the file. */
let maker: GifMaker;
self.addEventListener('message', ({ data }: MessageEvent<GifRequest>) => {
  if (data.kind === 'start') maker = new GifMaker(data.width, data.height, data.delay, data.sample);
  else if (data.kind === 'frame') maker.add(data.pixels);
  self.postMessage(data.kind === 'finish' ? maker.finish() : null);
});
