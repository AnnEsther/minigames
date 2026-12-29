import './style.css';
import type { GameModule } from '../../shared/game';
import { createKitList } from './kit-list';
import { pictures } from './pictures';
import { openPlayScreen, type PlayScreen } from './play';
import { Progress } from './progress';

export const game: GameModule = {
  mount(host, context) {
    const progress = new Progress(context.storage);
    let screen: PlayScreen | null = null;
    let request = 0;

    return {
      async show(path) {
        const thisRequest = ++request;
        await screen?.close();
        screen = null;
        const picture = pictures.find((p) => p.id === path) ?? (path ? await progress.ownPicture(path) : undefined);
        if (thisRequest !== request) return;
        if (!picture) {
          const list = await createKitList(pictures, progress, context);
          if (thisRequest === request) host.replaceChildren(list);
          return;
        }
        const saved = await progress.load(picture);
        if (thisRequest !== request) return;
        screen = openPlayScreen(host, context, progress, picture, saved);
        if (document.hidden) screen.pause();
      },
      pause: () => screen?.pause(),
      resume: () => screen?.resume(),
      unmount() {
        request++;
        void screen?.close();
        screen = null;
      },
    };
  },
};
