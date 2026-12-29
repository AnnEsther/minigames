import type { Storage } from '../../shared/storage';
import type { GameState } from './core/types';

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
