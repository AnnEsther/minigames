import { formatTime } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { photoCard } from '../../shared/photo';
import { starText } from './core/score';
import { UNMARKED, type Picture } from './core/kit';
import { photoKit } from './photo';
import { pictureRevision, type Progress, type SavedKit } from './progress';

/** Draws the picture as gems, faded where none are placed yet. */
export function drawGems(canvas: HTMLCanvasElement, picture: Picture, saved?: SavedKit): void {
  const size = Math.max(picture.w, picture.h);
  const unit = Math.max(4, Math.min(10, 800 / size));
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
    c.arc(x - unit * 0.12, y - unit * 0.14, unit * 0.16, 0, 7);
    c.fill();
  });
}

export async function createKitList(builtIn: Picture[], progress: Progress, context: GameContext): Promise<HTMLElement> {
  const [all, own, bests] = await Promise.all([progress.all(), progress.ownPictures(), progress.bests()]);
  const page = element('main', 'picture-list');
  const inner = element('div', 'page');
  const top = element('header', 'page-top');
  top.append(button('Home', context.exit), element('h1', '', 'Crystal Pictures'), button('Settings', context.openSettings));
  const grid = element('ol', 'picture-grid cp-grid');
  grid.append(photoCard(page, photoKit(progress, context.go), 'Turn a photo into gems'));
  for (const picture of [...own, ...builtIn]) {
    const found = all.get(picture.id);
    const saved = found?.revision === pictureRevision(picture) ? found : undefined;
    const total = picture.cells.filter((c) => c !== UNMARKED).length;
    const note = saved?.finished ? 'Finished' : saved?.gems.length ? `${Math.floor((saved.gems.length / total) * 100)}% done` : `${total} gems, ${picture.colors.length} colors`;
    const item = element('li');
    const card = button('', () => context.go(picture.id), 'picture-card');
    card.classList.toggle('picture-done', !!saved?.finished);
    const canvas = element('canvas');
    drawGems(canvas, picture, saved);
    card.append(canvas, element('strong', '', picture.name), element('small', '', note));
    const record = bests.get(picture.id);
    if (record) {
      const stars = element('small', 'stars', starText(record.stars));
      stars.setAttribute('role', 'img');
      stars.setAttribute('aria-label', `${record.stars} of 3 stars`);
      card.append(stars, element('small', '', `Best ${formatTime(record.seconds)} · ${record.accuracy}%`));
    }
    item.append(card);
    grid.append(item);
  }
  inner.append(top, element('p', '', 'Choose a kit'), grid);
  page.append(inner);
  return page;
}
