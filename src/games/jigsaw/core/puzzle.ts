import type { Cut } from './cut';

/** Pieces lying on the mat that move as one. Piece (col, row) lies at (x + col, y + row). */
export interface Group {
  id: number;
  x: number;
  y: number;
  pieces: number[];
  /** Among parts of the same size, higher ones were put down later and lie on top. */
  order: number;
}

/** How far off, in pieces, two matching pieces may be put down and still lock. */
export const REACH = 0.28;

/** Which pieces lie where on the mat and which are locked together. Pieces in no group are still in the pile. */
export class Puzzle {
  readonly groups = new Map<number, Group>();
  /** Size of the mat, in pieces. */
  readonly width: number;
  readonly height: number;
  private readonly groupOf: (Group | null)[];
  private nextId = 0;
  private nextOrder = 0;

  constructor(readonly cut: Cut, groups: readonly Omit<Group, 'id' | 'order'>[] = []) {
    this.width = cut.cols * 1.3 + 1.4;
    this.height = cut.rows * 1.3 + 1.4;
    this.groupOf = new Array<Group | null>(cut.count).fill(null);
    for (const { x, y, pieces } of groups) this.add(x, y, [...pieces]);
  }

  groupAt(piece: number): Group | null {
    return this.groupOf[piece] ?? null;
  }

  get isDone(): boolean {
    return this.groups.size === 1 && [...this.groups.values()][0]!.pieces.length === this.cut.count;
  }

  /** The largest number of pieces joined so far. */
  get joined(): number {
    return Math.max(0, ...[...this.groups.values()].map((g) => (g.pieces.length > 1 ? g.pieces.length : 0)));
  }

  isOnMat(x: number, y: number): boolean {
    return x > 0 && y > 0 && x < this.width && y < this.height;
  }

  /** Takes a piece out of the pile, with its middle at (x, y). */
  take(piece: number, x: number, y: number): Group {
    const { col, row } = this.cut.place(piece);
    return this.groupOf[piece] ?? this.add(x - col, y - row, [piece]);
  }

  /** Puts a single piece back in the pile. */
  putBack(group: Group): void {
    if (group.pieces.length !== 1) return;
    this.groupOf[group.pieces[0]!] = null;
    this.groups.delete(group.id);
  }

  /** Puts a group down and locks everything that fits. Returns the pieces along the new joins, two for each. */
  drop(group: Group, x: number, y: number): [number, number][] {
    group.x = x;
    group.y = y;
    group.order = this.nextOrder++;
    this.keepOnMat(group);
    const joins: [number, number][] = [];
    let moved = group;
    for (;;) {
      const match = this.findMatch(moved);
      if (match === null) break;
      const other = this.groupOf[match]!;
      // The smaller part slides into place, so a big finished part never jumps.
      const [stays, comes] = other.pieces.length >= moved.pieces.length ? [other, moved] : [moved, other];
      for (const piece of comes.pieces) {
        for (const n of this.cut.neighbours(piece)) if (this.groupOf[n] === stays) joins.push([piece, n]);
      }
      for (const piece of comes.pieces) this.groupOf[piece] = stays;
      stays.pieces.push(...comes.pieces);
      stays.order = Math.max(stays.order, comes.order);
      this.groups.delete(comes.id);
      moved = stays;
    }
    this.keepOnMat(moved);
    return joins;
  }

  /** How many layers of other pieces each group rests on. Smaller parts lie on larger ones, so nothing gets lost underneath. */
  layers(): Map<Group, number> {
    const spots = new Map<string, { x: number; y: number; group: Group }[]>();
    const layers = new Map<Group, number>();
    for (const group of [...this.groups.values()].sort((a, b) => b.pieces.length - a.pieces.length || a.order - b.order)) {
      let layer = 0;
      const mine: { x: number; y: number; group: Group }[] = group.pieces.map((piece) => {
        const { col, row } = this.cut.place(piece);
        return { x: group.x + col, y: group.y + row, group };
      });
      for (const p of mine) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            for (const q of spots.get(`${Math.floor(p.x) + dx},${Math.floor(p.y) + dy}`) ?? []) {
              // Tabs reach a little further than the piece itself.
              if (Math.abs(p.x - q.x) < 1.2 && Math.abs(p.y - q.y) < 1.2) layer = Math.max(layer, layers.get(q.group)! + 1);
            }
          }
        }
      }
      layers.set(group, layer);
      for (const p of mine) {
        const key = `${Math.floor(p.x)},${Math.floor(p.y)}`;
        const there = spots.get(key);
        if (there) there.push(p);
        else spots.set(key, [p]);
      }
    }
    return layers;
  }

  private add(x: number, y: number, pieces: number[]): Group {
    const group: Group = { id: this.nextId++, x, y, pieces, order: this.nextOrder++ };
    this.groups.set(group.id, group);
    for (const piece of pieces) this.groupOf[piece] = group;
    return group;
  }

  /** A piece of another group that belongs beside this one and lies there closely enough, or null. */
  private findMatch(group: Group): number | null {
    let best: number | null = null;
    let nearest = REACH;
    for (const piece of group.pieces) {
      for (const n of this.cut.neighbours(piece)) {
        const other = this.groupOf[n];
        if (!other || other === group) continue;
        // Groups that fit together have the same origin.
        const off = Math.hypot(other.x - group.x, other.y - group.y);
        if (off < nearest) [best, nearest] = [n, off];
      }
    }
    return best;
  }

  private keepOnMat(group: Group): void {
    const places = group.pieces.map((p) => this.cut.place(p));
    const cols = places.map((p) => p.col), rows = places.map((p) => p.row);
    const fit = (at: number, low: number, high: number, size: number): number => Math.max(0.6 - low, Math.min(size - 0.6 - high, at));
    group.x = fit(group.x, Math.min(...cols), Math.max(...cols), this.width);
    group.y = fit(group.y, Math.min(...rows), Math.max(...rows), this.height);
  }
}
