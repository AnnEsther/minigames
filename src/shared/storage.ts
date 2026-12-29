import { createStore, del, entries, get, set } from 'idb-keyval';

/** Saved data for one game (or the shell). Everything stays in this browser. */
export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Everything whose key starts with `prefix`, with the prefix removed. */
  list<T>(prefix: string): Promise<Map<string, T>>;
}

const db = createStore('game-box', 'saved');
/** Stands in when the browser blocks storage, so games still work for the visit. */
const memory = new Map<string, unknown>();
let blocked = false;

async function attempt<T>(action: () => Promise<T>, fallback: () => T): Promise<T> {
  if (!blocked) {
    try {
      return await action();
    } catch (error) {
      blocked = true;
      console.warn('Saving is unavailable; progress will last until this page closes.', error);
    }
  }
  return fallback();
}

export function openStorage(area: string): Storage {
  const full = (key: string) => `${area}/${key}`;
  return {
    get: <T>(key: string) => attempt(() => get<T>(full(key), db), () => memory.get(full(key)) as T | undefined),
    set: (key, value) => attempt(() => set(full(key), value, db), () => void memory.set(full(key), value)),
    remove: (key) => attempt(() => del(full(key), db), () => void memory.delete(full(key))),
    async list<T>(prefix: string) {
      const every = await attempt(() => entries<string, T>(db), () => [...memory] as [string, T][]);
      const start = full(prefix);
      return new Map(every.filter(([k]) => k.startsWith(start)).map(([k, v]) => [k.slice(start.length), v]));
    },
  };
}

/** Ask the browser not to clear saved games when space runs low. */
export function keepStorage(): void {
  void navigator.storage?.persist?.().catch(() => false);
}
