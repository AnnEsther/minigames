import { applyPalette, GIFEncoder, quantize } from 'gifenc';

/** Color index that means "same as the frame before". */
const SAME = 255;
/** Squared color distance too small to notice in a moving picture. Skipping such changes makes files far smaller. */
const UNSEEN = 260;

/** Builds a GIF that loops forever. All frames share one set of colors, so nothing flickers. */
export class GifMaker {
  private readonly gif = GIFEncoder();
  private readonly palette: number[][];
  private shown: Uint8Array | null = null;

  /** `sample`: pixels from across the whole animation, to choose the colors from. */
  constructor(private readonly width: number, private readonly height: number, private readonly delay: number, sample: Uint8ClampedArray) {
    this.palette = quantize(sample, SAME);
    while (this.palette.length <= SAME) this.palette.push([0, 0, 0]);
  }

  add(pixels: Uint8ClampedArray): void {
    const index = applyPalette(pixels, this.palette.slice(0, SAME));
    const { shown } = this;
    if (!shown) {
      this.shown = index.slice();
      this.gif.writeFrame(index, this.width, this.height, { palette: this.palette, delay: this.delay, dispose: 1 });
      return;
    }
    for (let i = 0; i < index.length; i++) {
      const a = this.palette[index[i]!]!, b = this.palette[shown[i]!]!;
      if ((a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2 < UNSEEN) index[i] = SAME;
      else shown[i] = index[i]!;
    }
    this.gif.writeFrame(index, this.width, this.height, { delay: this.delay, dispose: 1, transparent: true, transparentIndex: SAME });
  }

  finish(): Uint8Array<ArrayBuffer> {
    this.gif.finish();
    return this.gif.bytes();
  }
}
