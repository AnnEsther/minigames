import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { EMPTY } from './core/types';
import { unpackCells, type PackedLevel } from './levels/format';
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
  const [cleared, unfinished] = await Promise.all([progress.cleared(), progress.unfinished()]);
  const open = openLevels(levels.map((l) => l.id), cleared);
  const page = element('main', 'picture-list');
  const inner = element('div', 'page');
  const top = element('header', 'page-top');
  top.append(button('Home', context.exit), element('h1', '', 'Sugar Trail'), button('Settings', context.openSettings));
  const grid = element('ol', 'picture-grid');
  levels.forEach((level, i) => {
    const item = element('li');
    const card = button('', () => context.go(level.id), 'picture-card');
    const note = !open.has(level.id) ? 'Locked' : unfinished.has(level.id) ? 'In progress' : cleared.has(level.id) ? 'Cleared' : '';
    card.disabled = !open.has(level.id);
    card.classList.toggle('picture-done', cleared.has(level.id));
    card.append(thumbnail(level), element('strong', '', `${i + 1}. ${level.name}`), element('small', '', note));
    item.append(card);
    grid.append(item);
  });
  const count = levels.filter((l) => cleared.has(l.id)).length;
  inner.append(top, element('p', '', `${count} of ${levels.length} pictures cleared`), grid);
  page.append(inner);
  return page;
}
