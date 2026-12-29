import type { GameModule } from '../shared/game';

export interface GameEntry {
  id: string;
  title: string;
  tagline: string;
  load(): Promise<GameModule>;
}

/** To add a game: create its folder and list it here. Its code is only fetched when it is opened. */
export const games: GameEntry[] = [
  {
    id: 'sugar-trail',
    title: 'Sugar Trail',
    tagline: 'Send the right ants to clear the sugar picture',
    load: async () => (await import('./sugar-trail')).game,
  },
];
