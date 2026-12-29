import { formatTime, PlayClock } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { settings } from '../../shared/settings';
import { sound } from '../../shared/sound';
import { keepStorage } from '../../shared/storage';
import { colorName } from './color-name';
import { addSlot, canDispatch, createGame, dispatch } from './core/rules';
import { QUEUE_COUNT, type GameState } from './core/types';
import { levelRevision, unpackLevel, type PackedLevel } from './levels/format';
import type { Progress, SavedGame } from './progress';
import { Stage } from './render/stage';

const UNDOS = 3;

export interface PlayOptions {
  packed: PackedLevel;
  saved: SavedGame | null;
  /** Id of the level after this one. */
  next: string | null;
  tutorial: boolean;
  /** Made from the player's own photo. */
  own: boolean;
}

export interface PlayScreen {
  pause(): void;
  resume(): void;
  close(): void;
}

export function openPlayScreen(host: HTMLElement, context: GameContext, progress: Progress, options: PlayOptions): PlayScreen {
  const { packed, saved, next } = options;
  const level = unpackLevel(packed);
  const revision = levelRevision(packed);
  const names = level.palette.map(colorName);

  let state: GameState = saved?.state ?? createGame(level);
  let history: GameState[] = saved?.history ?? [];
  let undosLeft = saved?.undosLeft ?? UNDOS;
  let extraUsed = saved?.extraUsed ?? false;
  let taps: number[] = [];
  let deleted = false;
  let resultShown = false;
  let started = history.length > 0;
  /** A game begun before there was a clock can't set a record. */
  let timed = !saved || saved.seconds !== undefined;
  let best: Promise<number | null> = Promise.resolve(null);

  const root = element('div', 'game-root');
  const bar = element('header', 'game-bar');
  const title = element('div', 'game-title');
  const time = element('span', 'game-time');
  title.append(element('h1', '', level.name), time);
  const hint = element('p', 'game-hint');
  hint.setAttribute('role', 'status');
  const status = element('p', 'sr-only');
  status.setAttribute('role', 'status');
  const dialog = element('dialog', 'dialog');
  const undo = button('', undoMove);
  const extra = button('+1 slot', useExtraSlot);
  bar.append(button('Levels', () => context.go('')), title, undo, extra, button('Menu', openMenu));
  const queueButtons = Array.from({ length: QUEUE_COUNT }, (_, q) => button('', () => tap(q), 'st-queue'));
  root.append(bar, hint, ...queueButtons, status, dialog);
  host.replaceChildren(root);
  // Escape may close the menu, but a result needs an answer.
  dialog.addEventListener('cancel', (e) => resultShown && e.preventDefault());

  const stage = new Stage(root, level, settings.value, {
    bite: sound.bite,
    progress: onProgress,
    layout: (rects) => rects.forEach((r, q) => Object.assign(queueButtons[q]!.style, {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    })),
  });
  const clock = new PlayClock(saved?.seconds ?? 0, () => started && state.status === 'playing', (s) => (time.textContent = formatTime(s)), save);
  stage.sync(state);
  const stopListening = settings.onChange((s) => stage.setOptions(s));
  window.addEventListener('keydown', onKey);
  refresh();

  function save(): void {
    if (state.status === 'won' || (!history.length && !extraUsed && undosLeft === UNDOS)) void progress.forget(level.id);
    else void progress.save(level.id, { revision, state, history, undosLeft, extraUsed, ...(timed && { seconds: clock.seconds }) });
  }

  function changed(): void {
    save();
    refresh();
  }

  function restart(): void {
    closeDialog();
    state = createGame(level);
    history = [];
    taps = [];
    undosLeft = UNDOS;
    extraUsed = false;
    started = false;
    timed = true;
    clock.reset();
    stage.sync(state);
    changed();
  }

  function undoMove(): void {
    const previous = history.pop();
    if (!previous) return;
    undosLeft--;
    state = previous;
    // An extra slot added since then stays.
    while (extraUsed && state.slots.length <= level.slots) state = addSlot(state);
    taps = [];
    closeDialog();
    stage.sync(state);
    changed();
  }

  function useExtraSlot(): void {
    extraUsed = true;
    state = addSlot(state);
    closeDialog();
    stage.setSlotCount(state.slots.length);
    changed();
  }

  function tap(queue: number): void {
    if (document.querySelector('dialog[open]')) return;
    started = true;
    if (taps.length < QUEUE_COUNT) taps.push(queue);
    playTaps();
  }

  /** Taps wait here while the slot they need is still visibly emptying. */
  function playTaps(): void {
    while (taps.length) {
      const queue = taps[0]!;
      if (!canDispatch(state, queue)) {
        taps.shift();
        continue;
      }
      const slot = state.slots.findIndex((s, i) => s === null && stage.isSlotFree(i));
      if (slot < 0) return;
      taps.shift();
      const result = dispatch(state, queue, slot)!;
      history = [...history, state].slice(-UNDOS);
      // Read before the move ends the game and with it the clock.
      const { seconds } = clock;
      state = result.state;
      sound.send();
      stage.play(queue, slot, result.trips);
      if (state.status === 'won') {
        best = progress.markCleared(level.id, timed ? seconds : null);
        keepStorage();
      }
      changed();
    }
  }

  function onProgress(): void {
    playTaps();
    if (state.status !== 'playing' && !stage.busy && !resultShown) void showResult();
  }

  function refresh(): void {
    undo.textContent = `Undo (${undosLeft})`;
    undo.disabled = !history.length || undosLeft === 0 || state.status === 'won';
    extra.disabled = extraUsed || state.status === 'won';
    queueButtons.forEach((b, q) => {
      const queue = state.queues[q]!;
      const box = queue[0];
      b.disabled = !box;
      b.setAttribute('aria-label', box
        ? `Queue ${q + 1}: ${box.ants} ${names[box.color]} ants. ${queue.length - 1} more boxes behind.`
        : `Queue ${q + 1} is empty`);
    });
    const waiting = state.slots.filter((s) => s !== null);
    status.textContent = `${state.slots.length - waiting.length} of ${state.slots.length} slots free.`
      + waiting.map((s) => ` ${s.waiting} ${names[s.color]} ants waiting.`).join('');
    if (options.tutorial) {
      hint.textContent = state.status !== 'playing' ? ''
        : waiting.length ? "Some ants can't reach their color yet, so they wait. If every slot fills up with stuck ants, you lose."
        : !history.length ? 'Tap a box in the front row. Its ants fetch sugar of the same color.'
        : 'Ants walk around the picture but not through it. Clear the outside to reach the middle.';
    }
  }

  function openDialog(title: string, text: string, actions: HTMLButtonElement[]): void {
    const list = element('div', 'actions');
    actions[0]!.classList.add('primary');
    list.append(...actions);
    dialog.replaceChildren(element('h2', '', title), ...(text ? [element('p', '', text)] : []), list);
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog(): void {
    resultShown = false;
    dialog.close();
  }

  function openMenu(): void {
    openDialog(level.name, '', [
      button('Keep playing', closeDialog),
      button('Restart level', restart),
      button('Settings', context.openSettings),
      ...(options.own ? [button('Delete this picture', () => openDialog('Delete this picture?', `This removes ${level.name} from your levels. It can't be undone.`, [
        button('Keep it', closeDialog), button('Delete it', () => {
          deleted = true;
          void progress.removeLevel(level.id).then(() => context.go(''));
        }),
      ]))] : []),
      button('All levels', () => context.go('')),
    ]);
  }

  async function showResult(): Promise<void> {
    resultShown = true;
    if (state.status === 'won') {
      sound.win();
      const record = await best;
      if (!root.isConnected || state.status !== 'won') return;
      const { seconds } = clock;
      const times = !timed || record === null ? '' : record < seconds ? ` Your time was ${formatTime(seconds)}; your best is ${formatTime(record)}.` : ` Your time was ${formatTime(seconds)}, your best so far.`;
      openDialog('All cleared!', (next || options.own ? `You finished ${level.name}.` : `You finished ${level.name}, the last picture.`) + times, [
        ...(next ? [button('Next level', () => context.go(next))] : []),
        button('Play again', restart),
        button('All levels', () => context.go('')),
      ]);
      return;
    }
    sound.lose();
    openDialog('The ants are stuck', 'Every slot is full and none of the waiting ants can reach their color.', [
      ...(history.length && undosLeft ? [button(`Undo (${undosLeft} left)`, undoMove)] : []),
      ...(extraUsed ? [] : [button('Add a slot', useExtraSlot)]),
      button('Restart level', restart),
      button('All levels', () => context.go('')),
    ]);
  }

  function onKey(e: KeyboardEvent): void {
    const queue = Number(e.key) - 1;
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && queue >= 0 && queue < QUEUE_COUNT) tap(queue);
  }

  return {
    pause() {
      if (state.status === 'playing') save();
      stage.pause();
    },
    resume: () => stage.resume(),
    close() {
      if (state.status === 'playing' && !deleted) save();
      clock.stop();
      window.removeEventListener('keydown', onKey);
      stopListening();
      stage.dispose();
      root.remove();
    },
  };
}
