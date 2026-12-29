import type { Storage } from '../../shared/storage';
import type { Gem, Kit, Picture } from './core/kit';
import { best, type Result } from './core/score';

/** A picture in progress or finished. Gems are stored as [spot, color, dx, dy, turn], offsets in thousandths. */
export interface SavedKit {
  revision: string;
  gems: [number, number, number, number, number][];
  color: number;
  wax: number;
  peeled: boolean;
  finished: boolean;
  /** Seconds played. Missing in kits saved before there was a clock. */
  seconds?: number;
  /** Gems pressed onto a symbol they don't match. */
  wrong?: number;
}

/** Changes when the picture is redrawn, so old gems never land on a different picture. */
export function pictureRevision(picture: Picture): string {
  let hash = 5381;
  for (const cell of [picture.w, ...picture.cells]) hash = ((hash * 33) ^ (cell + 2)) >>> 0;
  return hash.toString(36);
}

export const packGems = (kit: Kit): SavedKit['gems'] =>
  kit.gems.flatMap((g, i) => (g ? [[i, g.color, Math.round(g.dx * 1000), Math.round(g.dy * 1000), Math.round(g.turn * 1000)] as [number, number, number, number, number]] : []));

export function unpackGems(saved: SavedKit['gems']): (Gem | null)[] {
  const gems: (Gem | null)[] = [];
  for (const [i, color, dx, dy, turn] of saved) gems[i] = { color, dx: dx / 1000, dy: dy / 1000, turn: turn / 1000 };
  return gems;
}

export class Progress {
  constructor(private readonly storage: Storage) {}

  all = (): Promise<Map<string, SavedKit>> => this.storage.list<SavedKit>('kit:');
  save = (id: string, kit: SavedKit): Promise<void> => this.storage.set(`kit:${id}`, kit);
  bests = (): Promise<Map<string, Result>> => this.storage.list<Result>('best:');

  /** Returns the record for a picture, now including this result. */
  async record(id: string, result: Result): Promise<Result> {
    const record = best(await this.storage.get<Result>(`best:${id}`), result);
    await this.storage.set(`best:${id}`, record);
    return record;
  }

  /** True the first time it is asked about something on this device. */
  async firstTime(what: string): Promise<boolean> {
    if (await this.storage.get(`seen:${what}`)) return false;
    await this.storage.set(`seen:${what}`, true);
    return true;
  }

  /** Pictures made from the player's own photos, newest first. */
  async ownPictures(): Promise<Picture[]> {
    return [...(await this.storage.list<Picture>('mine:')).values()].sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  addPicture = (picture: Picture): Promise<void> => this.storage.set(`mine:${picture.id}`, picture);
  ownPicture = (id: string): Promise<Picture | undefined> => this.storage.get<Picture>(`mine:${id}`);

  async removePicture(id: string): Promise<void> {
    await this.storage.remove(`kit:${id}`);
    await this.storage.remove(`best:${id}`);
    await this.storage.remove(`mine:${id}`);
  }

  async load(picture: Picture): Promise<SavedKit | null> {
    const saved = await this.storage.get<SavedKit>(`kit:${picture.id}`);
    return saved?.revision === pictureRevision(picture) ? saved : null;
  }
}
