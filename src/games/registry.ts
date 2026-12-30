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
  {
    id: 'crystal-pictures',
    title: 'Crystal Pictures',
    tagline: 'Pick up tiny gems with a pen and press them onto a printed picture',
    load: async () => (await import('./crystal-pictures')).game,
  },
  {
    id: 'jigsaw',
    title: 'Jigsaw Table',
    tagline: 'Dig pieces out of the pile and put the picture together',
    load: async () => (await import('./jigsaw')).game,
  },
  {
    id: 'world-asleep',
    title: 'The World Falls Asleep',
    tagline: 'A small woodland world to rest in when sleep is far away',
    load: async () => (await import('./world-asleep')).game,
  },
];
