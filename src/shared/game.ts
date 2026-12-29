import type { Storage } from './storage';

/** What the shell gives a game when it opens. */
export interface GameContext {
  /** This game's own saved data. */
  storage: Storage;
  /** Return to the home screen. */
  exit(): void;
  /** Move to a screen inside the game. The browser's back button works between them. */
  go(path: string): void;
  openSettings(): void;
}

export interface RunningGame {
  /** Show the screen for a path inside the game; '' is its first screen. */
  show(path: string): Promise<void>;
  pause(): void;
  resume(): void;
  unmount(): void;
}

/** Every game's entry module exports `game` with this shape. */
export interface GameModule {
  mount(host: HTMLElement, context: GameContext): RunningGame;
}
