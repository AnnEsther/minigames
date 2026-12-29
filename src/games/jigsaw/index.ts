import './style.css';
import type { GameModule } from '../../shared/game';
import { Cut } from './core/cut';
import { Pile } from './core/pile';
import { createPuzzleList, loadPicture } from './list';
import { openPlayScreen, type PlayScreen } from './play';
import { Progress } from './progress';

/** The physics engine is large, so it is only fetched when a puzzle opens. */
async function loadPhysics() {
  const { default: rapier } = await import('@dimforge/rapier3d-compat');
  await rapier.init();
  return rapier;
}
let physics: ReturnType<typeof loadPhysics> | undefined;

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
        const saved = path ? await progress.load(path) : undefined;
        const found = saved ? await loadPicture(progress, path) : null;
        if (thisRequest !== request) return;
        if (!saved || !found) {
          const list = await createPuzzleList(progress, context);
          if (thisRequest === request) host.replaceChildren(list);
          return;
        }
        // Try again next time if it couldn't be fetched.
        physics ??= loadPhysics().catch((error) => {
          physics = undefined;
          throw error;
        });
        const rapier = await physics;
        if (thisRequest !== request) return;
        const cut = new Cut(saved.cols, saved.rows, saved.seed, saved.cols * saved.rows > 300 ? 4 : 6);
        screen = openPlayScreen(host, context, progress, { id: path, ...found, saved, cut, pile: new Pile(rapier, cut) });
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
