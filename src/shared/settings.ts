import { openStorage } from './storage';

export interface Settings {
  sound: boolean;
  symbols: boolean;
  calm: boolean;
}

const storage = openStorage('shell');
const listeners = new Set<(s: Settings) => void>();
let current: Settings = {
  sound: true,
  symbols: false,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
};

export const settings = {
  get value(): Settings {
    return current;
  },
  async load(): Promise<void> {
    current = { ...current, ...(await storage.get<Partial<Settings>>('settings')) };
  },
  update(change: Partial<Settings>): void {
    current = { ...current, ...change };
    void storage.set('settings', current);
    listeners.forEach((l) => l(current));
  },
  /** Returns a function that stops listening. */
  onChange(listener: (s: Settings) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
