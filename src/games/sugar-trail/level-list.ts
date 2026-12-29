import { formatTime } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { photoCard } from '../../shared/photo';
import { EMPTY } from './core/types';
import { unpackCells, type PackedLevel } from './levels/format';
import { photoLevel } from './photo';
import { openLevels, type Progress } from './progress';

function thumbnail(level: PackedLevel): HTMLCanvasElement {
  const canvas = element('canvas');
  canvas.width = level.w;
  canvas.height = level.cells.length / level.w;
  const c = canvas.getContext('2d')!;
  unpackCells(level.cells).forEach((color, i) => {
    if (color === EMPTY) return;
    c.fillStyle = level.palette[color]!;
    c.fillRect(i % level.w, Math.floor(i / level.w), 1, 1);
  });
  return canvas;
}

export async function createLevelList(levels: PackedLevel[], progress: Progress, context: GameContext): Promise<HTMLElement> {
  const [cleared, unfinished, own, bests] = await Promise.all([progress.cleared(), progress.unfinished(), progress.ownLevels(), progress.bests()]);
  const open = openLevels(levels.map((l) => l.id), cleared);
  const page = element('main', 'picture-list');
  const inner = element('div', 'page');
  const top = element('header', 'page-top');
  top.append(button('Home', context.exit), element('h1', '', 'Sugar Trail'), button('Settings', context.openSettings));
  const grid = element('ol', 'picture-grid');
  grid.append(photoCard(page, photoLevel(progress, context.go), 'Turn a photo into sugar'));
  const add = (level: PackedLevel, title: string, isOpen: boolean): void => {
    const item = element('li');
    const card = button('', () => context.go(level.id), 'picture-card');
    const note = !isOpen ? 'Locked' : unfinished.has(level.id) ? 'In progress' : cleared.has(level.id) ? 'Cleared' : '';
    card.disabled = !isOpen;
    card.classList.toggle('picture-done', cleared.has(level.id));
    card.append(thumbnail(level), element('strong', '', title), element('small', '', note));
    const best = bests.get(level.id);
    if (best !== undefined) card.append(element('small', '', `Best ${formatTime(best)}`));
    item.append(card);
    grid.append(item);
  };
  own.forEach((level) => add(level, level.name, true));
  levels.forEach((level, i) => add(level, `${i + 1}. ${level.name}`, open.has(level.id)));
  const count = levels.filter((l) => cleared.has(l.id)).length;
  inner.append(top, element('p', '', `${count} of ${levels.length} pictures cleared`), grid);
  page.append(inner);
  return page;
}
