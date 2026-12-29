import './shell/shell.css';
import { games, type GameEntry } from './games/registry';
import { button, element } from './shared/dom';
import type { RunningGame } from './shared/game';
import { settings } from './shared/settings';
import { openStorage } from './shared/storage';
import { openSettings } from './shell/settings-dialog';

const app = document.querySelector<HTMLElement>('#app')!;
let running: { id: string; game: RunningGame } | null = null;
let visit = 0;

const goTo = (path: string): void => { location.hash = path ? `#/${path}` : '#/'; };

function closeGame(): void {
  running?.game.unmount();
  running = null;
  app.replaceChildren();
}

/** Routes look like #/game/screen, which works on any static host without server setup. */
async function route(): Promise<void> {
  const thisVisit = ++visit;
  document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
  const [, id = '', ...rest] = location.hash.split('/');
  const entry = games.find((g) => g.id === id);
  document.title = entry ? `${entry.title} · Game Box` : 'Game Box';
  if (running?.id !== entry?.id || !entry) closeGame();
  if (!entry) return showHome();
  try {
    if (!running) await openGame(entry, thisVisit);
    if (thisVisit === visit) await running?.game.show(rest.join('/'));
  } catch (error) {
    console.error(error);
    if (thisVisit === visit) showProblem();
  }
}

async function openGame(entry: GameEntry, thisVisit: number): Promise<void> {
  const module = await entry.load();
  if (thisVisit !== visit) return;
  running = {
    id: entry.id,
    game: module.mount(app, {
      storage: openStorage(entry.id),
      exit: () => goTo(''),
      go: (path) => goTo(path ? `${entry.id}/${path}` : entry.id),
      openSettings,
    }),
  };
}

function showHome(): void {
  const home = element('main', 'page');
  const top = element('header', 'page-top');
  top.append(element('h1', '', 'Game Box'), button('Settings', openSettings));
  const list = element('div', 'home-list');
  for (const g of games) {
    const card = element('a', 'home-card');
    card.href = `#/${g.id}`;
    card.append(element('strong', '', g.title), element('span', '', g.tagline));
    list.append(card);
  }
  home.append(top, list);
  app.replaceChildren(home);
}

function showProblem(): void {
  closeGame();
  const page = element('main', 'page');
  page.append(
    element('h1', '', "This game couldn't start"),
    element('p', '', 'It needs 3D graphics (WebGL), which may be turned off in this browser.'),
    button('Back to Game Box', () => goTo('')),
  );
  app.replaceChildren(page);
}

document.addEventListener('visibilitychange', () => (document.hidden ? running?.game.pause() : running?.game.resume()));
window.addEventListener('hashchange', () => void route());
void settings.load().then(route);
