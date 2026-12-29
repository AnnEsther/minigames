import type { Storage } from '../../shared/storage';
import type { Gem, Kit, Picture } from './core/kit';

/** A picture in progress or finished. Gems are stored as [spot, color, dx, dy, turn], offsets in thousandths. */
export interface SavedKit {
  revision: string;
  gems: [number, number, number, number, number][];
  color: number;
  wax: number;
  peeled: boolean;
  finished: boolean;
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
  forget = (id: string): Promise<void> => this.storage.remove(`kit:${id}`);

  async load(picture: Picture): Promise<SavedKit | null> {
    const saved = await this.storage.get<SavedKit>(`kit:${picture.id}`);
    return saved?.revision === pictureRevision(picture) ? saved : null;
  }
}
