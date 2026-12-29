export const UNMARKED = -1;

export interface GemColor {
  name: string;
  hex: string;
}

/** A printed picture: which color goes on each spot, or UNMARKED where the print shows through. */
export interface Picture {
  id: string;
  name: string;
  w: number;
  h: number;
  /** Color of the print where no gems go. */
  paper: string;
  colors: GemColor[];
  cells: number[];
}

/** A gem stuck to the picture. Nobody places them perfectly, so each keeps its own small offset and turn. */
export interface Gem {
  color: number;
  /** Offset from the middle of its spot, in spots. */
  dx: number;
  dy: number;
  turn: number;
}

/** How much of the player's aiming error stays visible; the glue and the neighbours take up the rest. */
const WOBBLE = 0.2;

/** Letters printed on the picture and the bags, chosen to be hard to mix up. */
export const SYMBOLS = ['A', '7', 'X', 'K', '3', 'R', 'Z', '5', 'M', 'T', '8', 'H', 'W', '4', 'E', 'C', '9', 'Y', 'D', 'L', 'P', 'U', 'J', 'N'];

/** The picture being worked on. Any gem sticks to any marked spot, right or wrong, as in a real kit. */
export class Kit {
  readonly gems: (Gem | null)[];

  constructor(readonly picture: Picture, gems?: readonly (Gem | null)[]) {
    this.gems = picture.cells.map((_, i) => gems?.[i] ?? null);
  }

  /** The spot under a point given in spots from the top left corner, or -1 if nothing is marked there. */
  spotAt(x: number, y: number): number {
    const { w, h, cells } = this.picture;
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= w || cy >= h) return -1;
    const spot = cy * w + cx;
    return cells[spot] === UNMARKED ? -1 : spot;
  }

  canPlace(spot: number): boolean {
    return spot >= 0 && this.picture.cells[spot] !== undefined && this.picture.cells[spot] !== UNMARKED && !this.gems[spot];
  }

  /** `errorX` and `errorY`: how far from the middle of the spot the pen came down. */
  place(spot: number, color: number, errorX = 0, errorY = 0, turn = 0): boolean {
    if (!this.canPlace(spot)) return false;
    const limit = (v: number): number => Math.max(-0.5, Math.min(0.5, v)) * WOBBLE;
    this.gems[spot] = { color, dx: limit(errorX), dy: limit(errorY), turn };
    return true;
  }

  lift(spot: number): Gem | null {
    const gem = this.gems[spot] ?? null;
    if (gem) this.gems[spot] = null;
    return gem;
  }

  /** Spots marked with a color that don't have the right gem yet. */
  missing(color: number): number[] {
    return [...this.picture.cells.keys()].filter((i) => this.picture.cells[i] === color && this.gems[i]?.color !== color);
  }

  /** How many are missing of each color. */
  missingCounts(): number[] {
    const counts = this.picture.colors.map(() => 0);
    this.picture.cells.forEach((color, i) => {
      if (color !== UNMARKED && this.gems[i]?.color !== color) counts[color]!++;
    });
    return counts;
  }

  mistakes(): number[] {
    return [...this.picture.cells.keys()].filter((i) => this.gems[i] && this.gems[i]!.color !== this.picture.cells[i]);
  }

  get total(): number {
    return this.picture.cells.filter((c) => c !== UNMARKED).length;
  }

  get placed(): number {
    return this.gems.filter(Boolean).length;
  }

  get isFull(): boolean {
    return this.placed === this.total;
  }

  get isDone(): boolean {
    return this.isFull && !this.mistakes().length;
  }
}
