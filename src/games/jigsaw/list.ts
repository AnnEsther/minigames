import { formatTime } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { addCard } from '../../shared/photo';
import { paintScene, scenes } from './pictures';
import type { Progress } from './progress';
import { choosePhoto, openSetup } from './setup';

const FULL = 2048;

/** Reads a kept photo. */
export async function openImage(image: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(image);
  const canvas = element('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

export async function loadPicture(progress: Progress, id: string): Promise<{ name: string; picture: HTMLCanvasElement } | null> {
  const scene = scenes.find((s) => s.id === id);
  if (scene) return { name: scene.name, picture: paintScene(scene, FULL) };
  const own = id ? await progress.ownPicture(id) : undefined;
  return own ? { name: own.name, picture: await openImage(own.image) } : null;
}

export async function createPuzzleList(progress: Progress, context: GameContext): Promise<HTMLElement> {
  const [games, own, bests] = await Promise.all([progress.all(), progress.ownPictures(), progress.bests()]);
  const page = element('main', 'picture-list');
  const inner = element('div', 'page');
  const top = element('header', 'page-top');
  top.append(button('Home', context.exit), element('h1', '', 'Jigsaw Table'), button('Settings', context.openSettings));
  const grid = element('ol', 'picture-grid js-grid');
  grid.append(addCard(() => choosePhoto(page, progress, context.go), 'Turn a photo into a jigsaw'));

  const add = (id: string, name: string, draw: (canvas: HTMLCanvasElement) => void): void => {
    const game = games.get(id);
    const records = Object.entries(bests.get(id) ?? {});
    const total = game ? game.cols * game.rows : 0;
    const joined = Math.max(0, ...(game?.groups.map((g) => (g.pieces.length > 1 ? g.pieces.length : 0)) ?? []));
    const playing = !!game && !game.finished;
    const card = button('', async () => {
      if (playing) return context.go(id);
      const found = await loadPicture(progress, id);
      if (found && page.isConnected) openSetup(page, progress, { id, ...found, bests: bests.get(id) ?? {} }, context.go);
    }, 'picture-card');
    card.classList.toggle('picture-done', !playing && records.length > 0);
    const canvas = element('canvas');
    draw(canvas);
    card.append(canvas, element('strong', '', name), element('small', '', playing ? `${joined} of ${total} joined` : records.length ? 'Finished' : ''));
    if (records.length) {
      const [pieces, seconds] = records.at(-1)!;
      card.append(element('small', '', `Best ${formatTime(seconds)} for ${pieces} pieces`));
    }
    const item = element('li');
    item.append(card);
    grid.append(item);
  };
  const small = (canvas: HTMLCanvasElement, picture: CanvasImageSource, w: number, h: number): void => {
    const scale = 360 / Math.max(w, h);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  };
  for (const { id, name, image } of own) {
    const picture = await openImage(image).catch(() => null);
    add(id, name, (canvas) => picture && small(canvas, picture, picture.width, picture.height));
  }
  for (const scene of scenes) {
    const picture = paintScene(scene, 720);
    add(scene.id, scene.name, (canvas) => small(canvas, picture, picture.width, picture.height));
  }
  inner.append(top, element('p', '', 'Choose a picture'), grid);
  page.append(inner);
  return page;
}
