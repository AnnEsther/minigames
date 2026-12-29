import type { Storage } from '../../shared/storage';
import type { GameState } from './core/types';
import type { PackedLevel } from './levels/format';

/** An unfinished level, saved after every move. */
export interface SavedGame {
  revision: string;
  state: GameState;
  /** Earlier states that can still be undone to, oldest first. */
  history: GameState[];
  undosLeft: number;
  extraUsed: boolean;
}

/** How many uncleared levels are open at once, so one hard level never blocks the rest. */
const OPEN_AHEAD = 3;

export class Progress {
  constructor(private readonly storage: Storage) {}

  cleared = async (): Promise<Set<string>> => new Set((await this.storage.list('cleared:')).keys());
  markCleared = (id: string): Promise<void> => this.storage.set(`cleared:${id}`, true);
  unfinished = async (): Promise<Set<string>> => new Set((await this.storage.list('game:')).keys());
  save = (id: string, game: SavedGame): Promise<void> => this.storage.set(`game:${id}`, game);
  forget = (id: string): Promise<void> => this.storage.remove(`game:${id}`);

  /** Levels made from the player's own photos, newest first. */
  async ownLevels(): Promise<PackedLevel[]> {
    return [...(await this.storage.list<PackedLevel>('mine:')).values()].sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  addLevel = (level: PackedLevel): Promise<void> => this.storage.set(`mine:${level.id}`, level);
  ownLevel = (id: string): Promise<PackedLevel | undefined> => this.storage.get<PackedLevel>(`mine:${id}`);

  async removeLevel(id: string): Promise<void> {
    for (const kind of ['game', 'cleared', 'mine']) await this.storage.remove(`${kind}:${id}`);
  }

  /** The saved game, unless the level has changed since. */
  async load(id: string, revision: string): Promise<SavedGame | null> {
    const saved = await this.storage.get<SavedGame>(`game:${id}`);
    return saved?.revision === revision ? saved : null;
  }
}

export function openLevels(ids: readonly string[], cleared: ReadonlySet<string>): Set<string> {
  let ahead = 0;
  return new Set(ids.filter((id) => cleared.has(id) || ahead++ < OPEN_AHEAD));
}
