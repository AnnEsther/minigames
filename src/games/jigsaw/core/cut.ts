import { createRng } from '../../../shared/rng';

export interface Point { x: number; y: number }

/** Columns and rows of roughly square pieces for a picture, close to the wanted number of pieces. */
export function planCut(count: number, aspect: number): { cols: number; rows: number } {
  const cols = Math.max(2, Math.round(Math.sqrt(count * aspect)));
  return { cols, rows: Math.max(2, Math.round(count / cols)) };
}

/** How far a tab may stick out of its piece, in pieces. */
export const TAB = 0.27;

/** Points of one cut from (0, 0) to (1, 0), without the last. The tab bulges towards positive y. */
function tabLine(random: () => number, steps: number): Point[] {
  const jitter = (): number => (random() - 0.5) * 0.07;
  const t = 0.1;
  const a = jitter(), b = jitter(), c = jitter(), d = jitter(), e = jitter();
  const p: [number, number][] = [
    [0, 0], [0.2, a], [0.5 + b + d, -t + c], [0.5 - t + b, t + c],
    [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c], [0.5 + t + b, t + c],
    [0.5 + b + d, -t + c], [0.8, e], [1, 0],
  ];
  const line: Point[] = [];
  for (let curve = 0; curve < 9; curve += 3) {
    for (let i = 0; i < steps; i++) {
      const s = i / steps, r = 1 - s;
      const at = (k: 0 | 1): number => r ** 3 * p[curve]![k] + 3 * r * r * s * p[curve + 1]![k] + 3 * r * s * s * p[curve + 2]![k] + s ** 3 * p[curve + 3]![k];
      line.push({ x: at(0), y: at(1) });
    }
  }
  return line;
}

/** Which way each side of a piece bulges: 1 for a tab, -1 for a hole, 0 for the straight edge of the picture. */
export interface Sides { top: number; right: number; bottom: number; left: number }

/** A picture cut into interlocking pieces, numbered row by row. The same seed always gives the same cut. */
export class Cut {
  /** Cuts between rows, and between columns. Each is shared by the two pieces beside it, so they fit exactly. */
  private readonly across: { line: Point[]; way: number }[] = [];
  private readonly down: { line: Point[]; way: number }[] = [];

  constructor(readonly cols: number, readonly rows: number, readonly seed: number, steps = 6) {
    const random = createRng(seed);
    const cut = () => ({ line: tabLine(random, steps), way: random() < 0.5 ? 1 : -1 });
    for (let i = 0; i < cols * (rows - 1); i++) this.across.push(cut());
    for (let i = 0; i < (cols - 1) * rows; i++) this.down.push(cut());
  }

  get count(): number {
    return this.cols * this.rows;
  }

  place(piece: number): { col: number; row: number } {
    return { col: piece % this.cols, row: Math.floor(piece / this.cols) };
  }

  neighbours(piece: number): number[] {
    const { col, row } = this.place(piece);
    return [
      ...(row > 0 ? [piece - this.cols] : []), ...(col < this.cols - 1 ? [piece + 1] : []),
      ...(row < this.rows - 1 ? [piece + this.cols] : []), ...(col > 0 ? [piece - 1] : []),
    ];
  }

  isEdge(piece: number): boolean {
    return this.neighbours(piece).length < 4;
  }

  sides(piece: number): Sides {
    const { col, row } = this.place(piece);
    const { cols } = this;
    return {
      top: row ? -this.across[(row - 1) * cols + col]!.way : 0,
      bottom: row < this.rows - 1 ? this.across[row * cols + col]!.way : 0,
      left: col ? -this.down[row * (cols - 1) + col - 1]!.way : 0,
      right: col < cols - 1 ? this.down[row * (cols - 1) + col]!.way : 0,
    };
  }

  /** The outline clockwise from the top left corner, around the middle of the piece, with y downwards. */
  outline(piece: number): Point[] {
    const { col, row } = this.place(piece);
    const { cols, rows } = this;
    const straight = { line: [{ x: 0, y: 0 }], way: 1 };
    const top = row ? this.across[(row - 1) * cols + col]! : straight;
    const bottom = row < rows - 1 ? this.across[row * cols + col]! : straight;
    const left = col ? this.down[row * (cols - 1) + col - 1]! : straight;
    const right = col < cols - 1 ? this.down[row * (cols - 1) + col]! : straight;
    /** The same cut walked from its other end. */
    const back = (line: Point[]): Point[] => [{ x: 1, y: 0 }, ...line.slice(1).reverse()];
    return [
      ...top.line.map((p) => ({ x: p.x - 0.5, y: p.y * top.way - 0.5 })),
      ...right.line.map((p) => ({ x: 0.5 + p.y * right.way, y: p.x - 0.5 })),
      ...back(bottom.line).map((p) => ({ x: p.x - 0.5, y: 0.5 + p.y * bottom.way })),
      ...back(left.line).map((p) => ({ x: p.y * left.way - 0.5, y: p.x - 0.5 })),
    ];
  }
}
