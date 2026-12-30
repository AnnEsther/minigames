declare module 'gifenc' {
  interface FrameOptions { palette?: number[][]; delay?: number; dispose?: number; transparent?: boolean; transparentIndex?: number; repeat?: number }
  export function GIFEncoder(): {
    writeFrame(index: Uint8Array, width: number, height: number, options?: FrameOptions): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
  };
  export function quantize(pixels: Uint8ClampedArray, colors: number): number[][];
  export function applyPalette(pixels: Uint8ClampedArray, palette: number[][]): Uint8Array;
}
