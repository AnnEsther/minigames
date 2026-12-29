import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { UNMARKED, type Picture } from './core/kit';
import { pictureRevision, type Progress, type SavedKit } from './progress';

/** The picture as gems, faded where none are placed yet. */
function thumbnail(picture: Picture, saved: SavedKit | undefined): HTMLCanvasElement {
  const canvas = element('canvas');
  const unit = 10;
  const size = Math.max(picture.w, picture.h);
  canvas.width = canvas.height = size * unit;
  const c = canvas.getContext('2d')!;
  const placed = new Set(saved?.gems.map((g) => g[0]));
  c.translate(((size - picture.w) / 2) * unit, ((size - picture.h) / 2) * unit);
  picture.cells.forEach((color, i) => {
    if (color === UNMARKED) return;
    const x = ((i % picture.w) + 0.5) * unit, y = (Math.floor(i / picture.w) + 0.5) * unit;
    c.globalAlpha = !saved || saved.finished || placed.has(i) ? 1 : 0.3;
    c.fillStyle = picture.colors[color]!.hex;
    c.beginPath();
    c.arc(x, y, unit * 0.47, 0, 7);
    c.fill();
    c.fillStyle = '#ffffff70';
    c.beginPath();
    c.arc(x - 1.2, y - 1.4, unit * 0.16, 0, 7);
    c.fill();
  });
  return canvas;
}

export async function createKitList(pictures: Picture[], progress: Progress, context: GameContext): Promise<HTMLElement> {
  const all = await progress.all();
  const page = element('main', 'picture-list');
  const inner = element('div', 'page');
  const top = element('header', 'page-top');
  top.append(button('Home', context.exit), element('h1', '', 'Crystal Pictures'), button('Settings', context.openSettings));
  const grid = element('ol', 'picture-grid cp-grid');
  for (const picture of pictures) {
    const found = all.get(picture.id);
    const saved = found?.revision === pictureRevision(picture) ? found : undefined;
    const total = picture.cells.filter((c) => c !== UNMARKED).length;
    const note = saved?.finished ? 'Finished' : saved?.gems.length ? `${Math.floor((saved.gems.length / total) * 100)}% done` : `${total} gems, ${picture.colors.length} colors`;
    const item = element('li');
    const card = button('', () => context.go(picture.id), 'picture-card');
    card.classList.toggle('picture-done', !!saved?.finished);
    card.append(thumbnail(picture, saved), element('strong', '', picture.name), element('small', '', note));
    item.append(card);
    grid.append(item);
  }
  inner.append(top, element('p', '', 'Choose a kit'), grid);
  page.append(inner);
  return page;
}
