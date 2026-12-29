import type { Storage } from '../../shared/storage';

/** A photo of the player's own. */
export interface OwnPicture { id: string; name: string; image: Blob }

/** A puzzle in progress or finished. Lengths are in pieces. */
export interface SavedPuzzle {
  cols: number;
  rows: number;
  seed: number;
  /** What lies on the mat, bottom first. */
  groups: { x: number; y: number; pieces: number[] }[];
  /** The pile: [piece, x, y, z, and its rotation]. Pieces on neither list still have to be poured. */
  pile: number[][];
  /** Pieces sorted into each drawer. Missing in puzzles begun before there were drawers. */
  drawers?: readonly number[][];
  /** Number of pieces that lie where they belong. */
  placed?: number;
  seconds: number;
  finished: boolean;
}

export class Progress {
  constructor(private readonly storage: Storage) {}

  all = (): Promise<Map<string, SavedPuzzle>> => this.storage.list<SavedPuzzle>('game:');
  load = (id: string): Promise<SavedPuzzle | undefined> => this.storage.get<SavedPuzzle>(`game:${id}`);
  save = (id: string, game: SavedPuzzle): Promise<void> => this.storage.set(`game:${id}`, game);

  async ownPictures(): Promise<OwnPicture[]> {
    return [...(await this.storage.list<OwnPicture>('mine:')).values()].sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  addPicture = (picture: OwnPicture): Promise<void> => this.storage.set(`mine:${picture.id}`, picture);
  ownPicture = (id: string): Promise<OwnPicture | undefined> => this.storage.get<OwnPicture>(`mine:${id}`);

  async removePicture(id: string): Promise<void> {
    await Promise.all(['game', 'best', 'mine'].map((kind) => this.storage.remove(`${kind}:${id}`)));
  }

  /** Best times in seconds, by number of pieces. */
  bests = (): Promise<Map<string, Record<number, number>>> => this.storage.list<Record<number, number>>('best:');

  /** Returns the best time for this picture and number of pieces, now including this one. */
  async record(id: string, pieces: number, seconds: number): Promise<number> {
    const bests = (await this.storage.get<Record<number, number>>(`best:${id}`)) ?? {};
    const best = Math.min(bests[pieces] ?? Infinity, seconds);
    await this.storage.set(`best:${id}`, { ...bests, [pieces]: best });
    return best;
  }
}
