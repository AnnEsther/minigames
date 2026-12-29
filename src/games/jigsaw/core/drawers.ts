export const DRAWERS = 6;

/** Where in the drawers a piece is, or would go. */
export interface DrawerSpot { drawer: number; index: number }

/** Loose pieces the player has set aside, in the order they were arranged. */
export class Drawers {
  readonly lists: readonly number[][];

  constructor(saved: readonly (readonly number[])[] = []) {
    this.lists = Array.from({ length: DRAWERS }, (_, i) => [...(saved[i] ?? [])]);
  }

  find(piece: number): DrawerSpot | null {
    for (const [drawer, list] of this.lists.entries()) {
      const index = list.indexOf(piece);
      if (index >= 0) return { drawer, index };
    }
    return null;
  }

  /** Puts a piece in a drawer, wherever it was before. The index counts the other pieces only. */
  put(piece: number, { drawer, index }: DrawerSpot): void {
    this.remove(piece);
    this.lists[drawer]!.splice(index, 0, piece);
  }

  remove(piece: number): void {
    const spot = this.find(piece);
    if (spot) this.lists[spot.drawer]!.splice(spot.index, 1);
  }
}
