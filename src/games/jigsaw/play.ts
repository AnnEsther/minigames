import { formatTime, PlayClock } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { settings } from '../../shared/settings';
import { sound } from '../../shared/sound';
import { keepStorage } from '../../shared/storage';
import type { Cut } from './core/cut';
import { THICK, type Pile } from './core/pile';
import { Puzzle, type Group } from './core/puzzle';
import type { Progress, SavedPuzzle } from './progress';
import { Table } from './render/table';

export interface PlayScreen {
  pause(): void;
  resume(): void;
  close(): Promise<void>;
}

export interface Playing {
  id: string;
  name: string;
  picture: HTMLCanvasElement;
  saved: SavedPuzzle;
  cut: Cut;
  pile: Pile;
}

/** What the pointer is moving, and where it was before. */
interface Held {
  group: Group;
  /** From the pointer to the group's origin, in pieces. */
  dx: number;
  dy: number;
  from: { x: number; y: number } | null;
}

export function openPlayScreen(host: HTMLElement, context: GameContext, progress: Progress, { id, name, picture, saved, cut, pile }: Playing): PlayScreen {
  const puzzle = new Puzzle(cut, saved.groups);
  let finished = saved.finished;
  let held: Held | null = null;
  let saveTimer = 0;
  let hintTimer = 0;
  let deleted = false;
  let locks = 0;
  let lastLock = 0;
  let edgesOnly = false;

  const root = element('div', 'game-root js-root');
  const bar = element('header', 'game-bar');
  const title = element('div', 'game-title');
  const time = element('span', 'game-time');
  const count = element('span', 'js-count');
  title.append(element('h1', '', name), time);
  bar.append(button('Puzzles', () => context.go('')), title, count, button('Menu', openMenu));
  const area = element('div', 'js-table');
  const hint = element('p', 'game-hint');
  hint.setAttribute('role', 'status');
  const tools = element('div', 'js-tools');
  const edges = button('Edges', showEdges);
  edges.setAttribute('aria-pressed', 'false');
  const peek = button('Picture', togglePicture);
  peek.setAttribute('aria-pressed', 'false');
  tools.append(button('Stir pile', stir), edges, peek, button('Zoom out', () => table.zoomOut()));
  const box = element('div', 'js-box');
  box.hidden = true;
  const lid = element('canvas');
  lid.width = Math.min(900, picture.width);
  lid.height = Math.round((lid.width * picture.height) / picture.width);
  lid.getContext('2d')!.drawImage(picture, 0, 0, lid.width, lid.height);
  lid.setAttribute('role', 'img');
  lid.setAttribute('aria-label', `The finished picture: ${name}`);
  box.append(lid);
  box.addEventListener('click', togglePicture);
  const dialog = element('dialog', 'dialog');
  root.append(bar, area, hint, tools, box, dialog);
  host.replaceChildren(root);

  const table = new Table(area, picture, cut, { matWidth: puzzle.width, matHeight: puzzle.height, pile: pile.size }, () => settings.value.calm, onFrame, () => showAll(true));
  const clock = new PlayClock(saved.seconds, () => !finished, (s) => (time.textContent = formatTime(s)), saveSoon);
  fillPile();
  refresh();
  if (finished) say('');
  else if (!puzzle.groups.size) say('Drag pieces from the pile onto the green mat. Pieces that fit together lock when they touch.', true);

  area.addEventListener('pointerdown', onDown);
  area.addEventListener('pointermove', onMove);
  area.addEventListener('pointerup', onUp);
  area.addEventListener('pointercancel', onCancel);
  area.addEventListener('contextmenu', stop);
  area.addEventListener('wheel', onWheel, { passive: false });

  /** Puts saved pieces back as they lay and lets the others fall. */
  function fillPile(): void {
    const known = new Set<number>();
    for (const [piece, x, y, z, qx, qy, qz, qw] of saved.pile as [number, number, number, number, number, number, number, number][]) {
      if (puzzle.groupAt(piece)) continue;
      known.add(piece);
      pile.add(piece, { x, y, z, qx, qy, qz, qw });
    }
    const falling = Array.from({ length: cut.count }, (_, i) => i).filter((i) => !known.has(i) && !puzzle.groupAt(i));
    if (!falling.length) return;
    pile.pour(falling);
    if (settings.value.calm) pile.settle(12);
    else window.setTimeout(() => sound.rattle(falling.length), 350);
  }

  // Saving and messages

  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    saveTimer = 0;
    const round = (v: number): number => Math.round(v * 1000) / 1000;
    const inHand = held && !held.from ? held.group : null;
    return progress.save(id, {
      cols: cut.cols, rows: cut.rows, seed: cut.seed, seconds: clock.seconds, finished,
      groups: [...puzzle.groups.values()].filter((g) => g !== inHand).sort((a, b) => a.order - b.order).map(({ x, y, pieces }) => ({ x: round(x), y: round(y), pieces })),
      pile: [...pile.pieces].map((piece) => {
        const p = pile.pose(piece);
        return [piece, ...[p.x, p.y, p.z, p.qx, p.qy, p.qz, p.qw].map(round)];
      }),
    });
  }

  function saveSoon(): void {
    saveTimer ||= window.setTimeout(() => void saveNow(), 600);
  }

  function say(text: string, stay = false): void {
    clearTimeout(hintTimer);
    hint.textContent = text;
    if (!stay) hintTimer = window.setTimeout(() => (hint.textContent = ''), 4500);
  }

  function refresh(): void {
    count.textContent = `${puzzle.joined} / ${cut.count}`;
    count.setAttribute('aria-label', `${puzzle.joined} of ${cut.count} pieces in the largest joined part`);
  }

  // Showing pieces

  function showGroup(group: Group, height: number, now = false): void {
    for (const piece of group.pieces) {
      const { col, row } = cut.place(piece);
      table.placeOnMat(piece, group.x + col, group.y + row, height, now);
    }
  }

  function showMat(now = false): void {
    for (const [group, layer] of puzzle.layers()) if (group !== held?.group) showGroup(group, layer * THICK, now);
  }

  function showPile(all: boolean): void {
    for (const piece of pile.pieces) if (all || !pile.isResting(piece)) table.placeInPile(piece, pile.pose(piece));
  }

  function showAll(now: boolean): void {
    showMat(now);
    showPile(true);
  }

  function onFrame(dt: number): boolean {
    const moving = pile.step(dt);
    if (moving) showPile(false);
    if (held) followEdge(dt);
    if (!moving && settling) saveSoon();
    settling = moving;
    return moving || (!!held && table.zoomed);
  }
  let settling = false;

  // Moving pieces

  const pointers = new Map<number, { x: number; y: number }>();
  let mode: 'none' | 'hold' | 'pan' | 'pinch' = 'none';
  let pointer = { x: 0, y: 0, touch: false };

  function stop(e: Event): void {
    e.preventDefault();
  }

  function onDown(e: PointerEvent): void {
    if (e.button) return;
    area.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      if (held) letGo();
      mode = 'pinch';
      return;
    }
    if (pointers.size > 1) return;
    pointer = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' };
    const piece = finished ? -1 : table.pieceAt(e.clientX, e.clientY, pointer.touch ? 11 : 0);
    mode = 'pan';
    if (piece < 0) return;
    mode = 'hold';
    const at = table.matPoint(e.clientX, e.clientY);
    const group = puzzle.groupAt(piece);
    if (group) held = { group, dx: group.x - at.x, dy: group.y - at.y, from: { x: group.x, y: group.y } };
    else {
      pile.remove(piece);
      const taken = puzzle.take(piece, at.x, at.y);
      // A finger would cover the piece, so it is held a little above it.
      held = { group: taken, dx: taken.x - at.x, dy: taken.y - at.y - (pointer.touch ? 0.75 : 0), from: null };
    }
    sound.pick();
    follow();
  }

  function onMove(e: PointerEvent): void {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, now);
    if (mode === 'pinch' && pointers.size === 2) {
      const other = [...pointers].find(([key]) => key !== e.pointerId)![1];
      const middle = (p: { x: number; y: number }): [number, number] => [(p.x + other.x) / 2, (p.y + other.y) / 2];
      table.panBy(...middle(before), ...middle(now));
      table.zoomBy(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y)), ...middle(now));
    } else if (mode === 'pan') table.panBy(before.x, before.y, now.x, now.y);
    else if (mode === 'hold') {
      pointer = { ...pointer, ...now };
      follow();
    }
  }

  /** Keeps what is held at the pointer. */
  function follow(): void {
    if (!held) return;
    const { group } = held;
    const at = table.matPoint(pointer.x, pointer.y);
    group.x = at.x + held.dx;
    group.y = at.y + held.dy;
    // Low over the mat, where it has to be lined up; high over the pile.
    showGroup(group, held.from || overMat(group) ? 0.3 : 1.5);
  }

  function overMat(group: Group): boolean {
    const { col, row } = cut.place(group.pieces[0]!);
    return puzzle.isOnMat(group.x + col, group.y + row);
  }

  /** Moves the view along when something is held at the edge of a magnified table. */
  function followEdge(dt: number): void {
    if (!table.zoomed) return;
    const r = area.getBoundingClientRect();
    const push = (at: number, low: number, high: number): number => (at < low + 44 ? 1 : at > high - 44 ? -1 : 0);
    const x = push(pointer.x, r.left, r.right), y = push(pointer.y, r.top, r.bottom);
    if (!x && !y) return;
    table.panBy(pointer.x, pointer.y, pointer.x + x * 520 * dt, pointer.y + y * 520 * dt);
    follow();
  }

  function onUp(e: PointerEvent): void {
    if (!pointers.delete(e.pointerId)) return;
    if (mode === 'hold' && held) putDown();
    if (!pointers.size) mode = 'none';
    else if (mode === 'pinch') mode = 'pan';
  }

  function onCancel(e: PointerEvent): void {
    pointers.delete(e.pointerId);
    if (held) letGo();
    if (!pointers.size) mode = 'none';
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (!held) table.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }

  function putDown(): void {
    const { group, from } = held!;
    if (group.pieces.length === 1 && !overMat(group)) return backToPile(group);
    held = null;
    if (!from) say('');
    const joins = puzzle.drop(group, group.x, group.y);
    if (joins.length) {
      // Joins that follow each other quickly climb the scale.
      const now = performance.now();
      locks = now - lastLock < 20_000 ? locks + 1 : 0;
      lastLock = now;
      sound.lock(locks);
      navigator.vibrate?.(18);
      table.flash(new Set(joins.flat()));
    } else sound.place();
    showMat();
    refresh();
    saveSoon();
    if (puzzle.isDone) finish();
  }

  /** Undoes a move that was interrupted. */
  function letGo(): void {
    const { group, from } = held!;
    if (!from) return backToPile(group);
    held = null;
    Object.assign(group, from);
    showMat();
  }

  function backToPile(group: Group): void {
    const piece = group.pieces[0]!;
    held = null;
    puzzle.putBack(group);
    pile.add(piece, { ...table.poseInPile(piece), y: 1.4 });
    if (settings.value.calm) {
      pile.settle(5);
      showPile(true);
    }
    sound.place();
    showMat();
    refresh();
    table.wake();
    saveSoon();
  }

  function finish(): void {
    const { seconds } = clock;
    finished = true;
    const recorded = progress.record(id, cut.count, seconds);
    void saveNow();
    keepStorage();
    table.markOnly(null);
    table.zoomOut();
    const [group] = puzzle.groups.values();
    puzzle.drop(group!, (puzzle.width - cut.cols + 1) / 2, (puzzle.height - cut.rows + 1) / 2);
    showMat();
    table.flash(group!.pieces);
    say('');
    window.setTimeout(() => sound.win(), 350);
    window.setTimeout(async () => {
      const best = await recorded;
      if (!root.isConnected) return;
      openDialog('Finished!', `You put all ${cut.count} pieces together in ${formatTime(seconds)}. ${best < seconds ? `Your best for ${cut.count} pieces is ${formatTime(best)}.` : `That is your best time for ${cut.count} pieces.`}`, [
        button('Admire it', () => dialog.close()), button('All puzzles', () => context.go('')),
      ]);
    }, settings.value.calm ? 300 : 2200);
  }

  // Tools

  function stir(): void {
    if (!pile.count) return say('The pile is empty. Every piece is on the mat.');
    pile.stir();
    sound.rattle(pile.count);
    if (settings.value.calm) {
      pile.settle(12);
      showPile(true);
    }
    table.wake();
  }

  function showEdges(): void {
    edgesOnly = !edgesOnly;
    edges.setAttribute('aria-pressed', String(edgesOnly));
    table.markOnly(edgesOnly ? (piece) => cut.isEdge(piece) : null);
  }

  function togglePicture(): void {
    box.hidden = !box.hidden;
    peek.setAttribute('aria-pressed', String(!box.hidden));
  }

  // Dialogs

  function openDialog(heading: string, text: string, actions: HTMLButtonElement[]): void {
    const list = element('div', 'actions');
    actions[0]!.classList.add('primary');
    list.append(...actions);
    dialog.replaceChildren(element('h2', '', heading), ...(text ? [element('p', '', text)] : []), list);
    if (!dialog.open) dialog.showModal();
  }

  function openMenu(): void {
    openDialog(name, '', [
      button('Keep going', () => dialog.close()),
      button('How it works', () => openDialog('How it works',
        'Drag pieces from the pile onto the green mat. A piece turns the right way up when you lift it. Put matching pieces side by side and they lock, and then move together. Drop a single piece on the pile to put it back. Pinch or scroll to magnify. Stir the pile to bring up buried pieces, and use Edges to spot the ones with a straight side.',
        [button('Got it', () => dialog.close())])),
      button('Settings', context.openSettings),
      ...(id.startsWith('my-') ? [button('Delete this picture', () => openDialog('Delete this picture?', `This removes ${name} and its puzzle. It can't be undone.`, [
        button('Keep it', () => dialog.close()), button('Delete it', deletePicture),
      ]))] : []),
      button('All puzzles', () => context.go('')),
    ]);
  }

  async function deletePicture(): Promise<void> {
    deleted = true;
    clearTimeout(saveTimer);
    saveTimer = 0;
    await progress.removePicture(id);
    context.go('');
  }

  return {
    pause() {
      if (held) letGo();
      pointers.clear();
      mode = 'none';
      if (!deleted) void saveNow();
      table.pause();
    },
    resume: () => table.resume(),
    async close() {
      clearTimeout(hintTimer);
      if (held) letGo();
      const saving = deleted ? null : saveNow();
      clearTimeout(saveTimer);
      clock.stop();
      table.dispose();
      pile.dispose();
      root.remove();
      await saving;
    },
  };
}
