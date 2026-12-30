import './style.css';
import type { GameModule } from '../../shared/game';
import { loadComfort } from './core/comfort';
import { World } from './world';

export const game: GameModule = {
  mount(host, context) {
    let world: World | null = null;
    let gone = false;
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
    const before = theme.content;
    theme.content = '#0b0e1f';
    return {
      async show(path) {
        if (!world) {
          const comfort = await loadComfort(context.storage);
          if (gone) return;
          world = new World(host, context, comfort);
        }
        // Coming in needs a tap, for the sound, so an address alone leads to the door.
        if (path && !world.inside) context.go('');
        else if (!path) world.door();
      },
      pause: () => world?.hide(),
      resume: () => world?.unhide(),
      unmount() {
        gone = true;
        world?.close();
        theme.content = before;
      },
    };
  },
};
