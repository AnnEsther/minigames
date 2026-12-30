import { openStorage } from './storage';

export interface Settings {
  sound: boolean;
  symbols: boolean;
  calm: boolean;
  /** Follows the device until the player chooses. */
  dark: boolean;
}

const storage = openStorage('shell');
const night = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<(s: Settings) => void>();
let current: Settings = {
  sound: true,
  symbols: false,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  dark: night.matches,
};
let choseDark = false;

function change(to: Partial<Settings>): void {
  current = { ...current, ...to };
  listeners.forEach((l) => l(current));
}

night.addEventListener('change', () => {
  if (!choseDark) change({ dark: night.matches });
});

export const settings = {
  get value(): Settings {
    return current;
  },
  async load(): Promise<void> {
    const saved = await storage.get<Partial<Settings>>('settings');
    choseDark = saved?.dark !== undefined;
    current = { ...current, ...saved };
  },
  update(to: Partial<Settings>): void {
    choseDark ||= to.dark !== undefined;
    change(to);
    const { dark, ...rest } = current;
    void storage.set('settings', choseDark ? { ...rest, dark } : rest);
  },
  /** Calls `listener` now and after every change. Returns a function that stops listening. */
  follow(listener: (s: Settings) => void): () => void {
    listener(current);
    return settings.onChange(listener);
  },
  /** Returns a function that stops listening. */
  onChange(listener: (s: Settings) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
