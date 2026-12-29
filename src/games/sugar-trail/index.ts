import './style.css';
import type { GameModule } from '../../shared/game';
import type { PackedLevel } from './levels/format';
import { levelRevision } from './levels/format';
import data from './levels/levels.json';
import { createLevelList } from './level-list';
import { openPlayScreen, type PlayScreen } from './play';
import { openLevels, Progress } from './progress';

const levels = data as unknown as PackedLevel[];

export const game: GameModule = {
  mount(host, context) {
    const progress = new Progress(context.storage);
    let screen: PlayScreen | null = null;
    let request = 0;

    return {
      async show(path) {
        const thisRequest = ++request;
        screen?.close();
        screen = null;
        const index = levels.findIndex((l) => l.id === path);
        const cleared = await progress.cleared();
        const open = openLevels(levels.map((l) => l.id), cleared);
        const own = index < 0 && path ? await progress.ownLevel(path) : undefined;
        const packed = own ?? levels[index];
        // Unknown and still-locked addresses fall back to the list.
        if (!packed || (!own && !open.has(packed.id))) {
          const list = await createLevelList(levels, progress, context);
          if (thisRequest === request) host.replaceChildren(list);
          return;
        }
        const saved = await progress.load(packed.id, levelRevision(packed));
        if (thisRequest !== request) return;
        screen = openPlayScreen(host, context, progress, {
          packed, saved, own: !!own, next: own ? null : levels[index + 1]?.id ?? null, tutorial: index === 0 && !cleared.has(packed.id),
        });
        if (document.hidden) screen.pause();
      },
      pause: () => screen?.pause(),
      resume: () => screen?.resume(),
      unmount() {
        request++;
        screen?.close();
        screen = null;
      },
    };
  },
};
