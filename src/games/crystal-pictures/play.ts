import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { createRng } from '../../shared/rng';
import { settings } from '../../shared/settings';
import { sound } from '../../shared/sound';
import { keepStorage } from '../../shared/storage';
import { Kit, SYMBOLS, type Picture } from './core/kit';
import { Tray } from './core/tray';
import { packGems, pictureRevision, unpackGems, type Progress, type SavedKit } from './progress';
import { Workbench } from './render/workbench';

/** Gems one dab of wax can pick up before the pen stops gripping. */
const WAX = 45;
const POUR = 40;
/** On touch screens the pen reaches out above the finger, so the finger never hides the spot. */
const REACH = 62;
const WIDE_PEN = 3;

export interface PlayScreen {
  pause(): void;
  resume(): void;
  close(): Promise<void>;
}

export function openPlayScreen(host: HTMLElement, context: GameContext, progress: Progress, picture: Picture, saved: SavedKit | null): PlayScreen {
  const kit = new Kit(picture, saved ? unpackGems(saved.gems) : undefined);
  const random = createRng(Date.now());
  const tray = new Tray(random);
  let color = saved?.color ?? -1;
  let wax = saved?.wax ?? WAX;
  let peeled = saved?.peeled ?? false;
  let finished = saved?.finished ?? false;
  let holding = 0;
  let saveTimer = 0;
  let hintTimer = 0;

  const root = element('div', 'game-root cp-root');
  const bar = element('header', 'game-bar');
  const count = element('span', 'cp-count');
  const title = element('h1', '', picture.name);
  bar.append(button('Kits', () => context.go('')), title, count, button('Menu', openMenu));
  const hint = element('p', 'game-hint');
  hint.setAttribute('role', 'status');
  const boardArea = element('div', 'cp-board');
  const bags = element('div', 'cp-bags');
  bags.setAttribute('aria-label', 'Bags of gems');
  const trayArea = element('div', 'cp-tray');
  const tools = element('div', 'cp-tools');
  const shake = button('Shake', shakeTray);
  const penWidth = button('', () => setTips(bench.hand.tips === 1 ? WIDE_PEN : 1));
  const tweezers = button('Tweezers', () => setTool(bench.hand.tool === 'pen' ? 'tweezers' : 'pen'));
  const overview = button('Zoom out', () => bench.zoomOut());
  tools.append(shake, penWidth, tweezers, overview);
  const dialog = element('dialog', 'dialog');
  const bagButtons = picture.colors.map((c, i) => {
    const bag = button('', () => openBag(i), 'cp-bag');
    const gem = element('span', 'cp-gem', SYMBOLS[i]);
    gem.style.setProperty('--gem', c.hex);
    bag.append(gem, element('span', 'cp-left'));
    bags.append(bag);
    return bag;
  });
  root.append(bar, hint, boardArea, bags, trayArea, tools, dialog);
  host.replaceChildren(root);

  const bench = new Workbench(root, boardArea, trayArea, kit, tray, () => settings.value.calm, !peeled);
  if (color >= 0 && !finished) fillTray();
  refresh();
  if (!peeled) say('Tap the picture to peel off its protective film.', true);
  else if (!finished) say(color < 0 ? 'Tap a bag to pour its gems into the tray.' : 'Welcome back. Pick up a gem and carry on.');

  for (const area of [boardArea, trayArea]) {
    area.addEventListener('pointerdown', onDown);
    area.addEventListener('pointermove', onMove);
    area.addEventListener('pointerup', onUp);
    area.addEventListener('pointercancel', onCancel);
    area.addEventListener('pointerleave', onLeave);
    area.addEventListener('contextmenu', stop);
  }
  boardArea.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('deviceorientation', onTilt);

  // Saving and messages

  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    saveTimer = 0;
    return progress.save(picture.id, { revision: pictureRevision(picture), gems: packGems(kit), color, wax, peeled, finished });
  }

  /** Placing gems is quick, so several changes are saved together. */
  function saveSoon(): void {
    saveTimer ||= window.setTimeout(() => void saveNow(), 500);
  }

  function say(text: string, stay = false): void {
    clearTimeout(hintTimer);
    hint.textContent = text;
    if (!stay) hintTimer = window.setTimeout(() => (hint.textContent = ''), 4500);
  }

  function refresh(): void {
    count.textContent = `${kit.placed} / ${kit.total}`;
    bagButtons.forEach((bag, i) => {
      const left = kit.missing(i).length;
      bag.lastElementChild!.textContent = left ? String(left) : '✓';
      bag.setAttribute('aria-pressed', String(i === color));
      bag.setAttribute('aria-label', `${SYMBOLS[i]}: ${picture.colors[i]!.name}, ${left} to place`);
      bag.title = picture.colors[i]!.name;
    });
    penWidth.textContent = bench.hand.tips === 1 ? 'Single pen' : 'Triple pen';
    tweezers.setAttribute('aria-pressed', String(bench.hand.tool === 'tweezers'));
    const { hand } = bench;
    hand.gems = holding;
    hand.color = picture.colors[color]?.hex ?? '#fff';
    hand.wax = wax / WAX;
    bench.looseColor = hand.color;
    bench.wake();
  }

  // Tray

  function openBag(i: number): void {
    if (!peeled) return say('Peel off the film first: tap the picture.', true);
    if (bench.hand.tool === 'tweezers') setTool('pen');
    if (i !== color) {
      holding = 0;
      color = i;
      tray.empty();
      fillTray();
      if (!kit.placed) say(`Look for ${SYMBOLS[i]} on the picture. Pick up a gem, then press it on.`);
    } else {
      if (tray.gems.length < POUR / 2) fillTray();
      bench.highlight(kit.missing(i), '#0a7d3b');
    }
    refresh();
    saveSoon();
  }

  function fillTray(): void {
    // Kits always include a few spares.
    const amount = Math.min(POUR, Math.max(12, kit.missing(color).length + 6)) - tray.gems.length;
    if (amount <= 0) return;
    tray.pour(amount);
    sound.rattle(amount);
    bench.wake();
  }

  function shakeTray(): void {
    if (color < 0) return say('Tap a bag to pour its gems into the tray.');
    tray.shake();
    sound.rattle(18);
    bench.wake();
  }

  function pickUp(x: number, y: number): void {
    const at = bench.trayPoint(x, y);
    if (bench.isOverWax(at)) {
      if (holding) return say('Put the gem down before dipping the pen.');
      wax = WAX;
      sound.wax();
      say('');
      bench.dab();
      refresh();
      saveSoon();
      return;
    }
    if (color < 0) return say('Tap a bag to pour its gems into the tray.');
    if (holding) {
      for (let i = 0; i < holding; i++) tray.putBack(at.x + i, at.y);
      holding = 0;
      sound.pick();
      return refresh();
    }
    if (!wax) {
      bench.dab();
      return say('The pen has lost its grip. Press it into the pink wax.');
    }
    const gems = tray.under(at.x, at.y, bench.hand.tips);
    bench.dab();
    if (!gems.length) {
      if (tray.gems.some((g) => g.up < 0.5 && Math.hypot(g.x - at.x, g.y - at.y) < 0.8)) say('That gem is upside down. Shake the tray to turn it over.');
      return;
    }
    tray.take(gems);
    holding = gems.length;
    wax = Math.max(0, wax - holding);
    sound.pick();
    if (!tray.gems.some((g) => g.targetUp)) say(tray.gems.length ? 'The rest are upside down. Shake the tray.' : 'Tap the bag to pour more.');
    refresh();
  }

  // Picture

  function press(x: number, y: number): void {
    const at = bench.boardPoint(x, y);
    const done: number[] = [];
    let kept = 0;
    for (let i = 0; i < holding; i++) {
      const spot = kit.spotAt(at.x + i, at.y);
      if (spot >= 0 && kit.place(spot, color, at.x + i - Math.floor(at.x + i) - 0.5, at.y - Math.floor(at.y) - 0.5, random() * 6.28)) done.push(spot);
      else kept++;
    }
    bench.aimAt(-1, true);
    if (!done.length) return;
    holding = kept;
    bench.pressGem(done);
    sound.press();
    navigator.vibrate?.(8);
    refresh();
    saveSoon();
    if (!kit.missing(color).length && !kit.isFull) say(`That was the last ${picture.colors[color]!.name} gem.`);
    if (kit.isDone) finish();
    else if (kit.isFull) {
      const wrong = kit.mistakes();
      bench.highlight(wrong, '#c01818');
      say(`${wrong.length} ${wrong.length === 1 ? "gem doesn't match its symbol. Lift it" : "gems don't match their symbols. Lift them"} off with the tweezers.`, true);
    }
  }

  function liftGem(x: number, y: number): void {
    const at = bench.boardPoint(x, y);
    const spot = kit.spotAt(at.x, at.y);
    bench.dab();
    if (spot < 0 || !kit.lift(spot)) return;
    finished = false;
    bench.showGem(spot);
    say('');
    sound.pick();
    refresh();
    saveSoon();
  }

  function peel(): void {
    if (peeled) return;
    peeled = true;
    sound.peel();
    bench.peelFilm(() => undefined);
    say('Tap a bag to pour its gems into the tray.', true);
    saveSoon();
  }

  function finish(): void {
    finished = true;
    holding = 0;
    void saveNow();
    keepStorage();
    refresh();
    bench.hand.visible = false;
    root.classList.remove('cp-hand');
    bench.celebrate();
    sound.win();
    say('');
    window.setTimeout(() => {
      if (!root.isConnected || !finished) return;
      openDialog('Finished!', `All ${kit.total} gems are in place. Move across the picture to see it sparkle.`, [
        button('Admire it', () => dialog.close()), button('All kits', () => context.go('')),
      ]);
    }, settings.value.calm ? 300 : 3800);
  }

  // Tools

  function setTool(tool: 'pen' | 'tweezers'): void {
    if (tool === 'tweezers' && holding) {
      for (let i = 0; i < holding; i++) tray.putBack(6 + i, 3);
      holding = 0;
    }
    bench.hand.tool = tool;
    if (tool === 'tweezers') say('Tap a gem on the picture to lift it off.');
    refresh();
  }

  function setTips(tips: number): void {
    if (holding) return say('Put the gem down before changing pens.');
    bench.hand.tool = 'pen';
    bench.hand.tips = tips;
    if (tips > 1) say('This pen lifts up to three gems and sets them side by side.');
    refresh();
  }

  // Pointer: one finger or the mouse works the pen, two fingers move and magnify the picture

  const fingers = new Map<number, { x: number; y: number }>();
  let gesture: 'pen' | 'look' | 'pinch' | null = null;
  let start = { x: 0, y: 0 };
  let moved = 0;

  function stop(e: Event): void {
    e.preventDefault();
  }

  /** Where the pen tip is for a pointer position. */
  function tipFor(e: PointerEvent): { x: number; y: number } {
    const away = e.pointerType === 'touch' && gesture === 'pen' ? Math.min(REACH, Math.max(0, moved - 8)) : 0;
    return { x: e.clientX, y: e.clientY - away };
  }

  function moveHand(e: PointerEvent): { x: number; y: number } {
    const tip = tipFor(e);
    Object.assign(bench.hand, tip, { visible: peeled && !finished });
    root.classList.toggle('cp-hand', bench.hand.visible);
    let spot = -1;
    if (holding && bench.zoneAt(tip.x, tip.y) === 'board') {
      const at = bench.boardPoint(tip.x, tip.y);
      spot = kit.spotAt(at.x, at.y);
    }
    bench.aimAt(spot, kit.canPlace(spot));
    return tip;
  }

  function onDown(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start = { x: e.clientX, y: e.clientY };
    const zone = bench.zoneAt(e.clientX, e.clientY);
    if (fingers.size === 2) {
      gesture = 'pinch';
      bench.aimAt(-1, true);
      return;
    }
    if (fingers.size > 2) return;
    moved = 0;
    const looking = zone === 'board' && (!holding || e.button > 0);
    gesture = looking ? 'look' : 'pen';
    moveHand(e);
    if (zone === 'tray' && !finished) {
      if (bench.hand.tool === 'tweezers') setTool('pen');
      if (peeled) pickUp(e.clientX, e.clientY);
    }
  }

  function onMove(e: PointerEvent): void {
    const rect = root.getBoundingClientRect();
    bench.tiltLight(((e.clientX - rect.left) / rect.width) * 2 - 1, ((e.clientY - rect.top) / rect.height) * 2 - 1);
    const before = fingers.get(e.pointerId);
    if (!before) {
      if (e.pointerType !== 'touch') moveHand(e);
      return;
    }
    if (gesture === 'pinch') {
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      if (!other) return;
      const gap = (p: { x: number; y: number }) => Math.max(10, Math.hypot(p.x - other.x, p.y - other.y));
      const now = { x: e.clientX, y: e.clientY };
      bench.panBy((before.x + other.x) / 2, (before.y + other.y) / 2, (now.x + other.x) / 2, (now.y + other.y) / 2);
      bench.zoomBy(gap(now) / gap(before), (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else {
      moved = Math.max(moved, Math.hypot(e.clientX - start.x, e.clientY - start.y));
      if (gesture === 'look' && moved > 6) bench.panBy(before.x, before.y, e.clientX, e.clientY);
      moveHand(e);
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function onUp(e: PointerEvent): void {
    const tip = tipFor(e);
    const was = gesture;
    release(e);
    if (was === 'pinch') return;
    const onBoard = bench.zoneAt(tip.x, tip.y) === 'board';
    if (was === 'look' && moved <= 6) {
      if (!peeled) peel();
      else if (bench.hand.tool === 'tweezers') liftGem(tip.x, tip.y);
      else if (!finished && !holding) say(color < 0 ? 'Tap a bag to pour its gems into the tray.' : 'The pen is empty. Pick up a gem from the tray.');
    } else if (was === 'pen' && holding && onBoard) press(tip.x, tip.y);
    if (e.pointerType === 'touch' && !holding) bench.hand.visible = false;
    bench.wake();
  }

  function onCancel(e: PointerEvent): void {
    release(e);
    bench.aimAt(-1, true);
  }

  function release(e: PointerEvent): void {
    fingers.delete(e.pointerId);
    // After a pinch, the finger still down should not start drawing.
    if (!fingers.size) gesture = null;
  }

  function onLeave(e: PointerEvent): void {
    if (e.pointerType === 'touch' || fingers.size) return;
    bench.hand.visible = false;
    bench.aimAt(-1, true);
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    bench.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }

  function onTilt(e: DeviceOrientationEvent): void {
    if (e.gamma === null || e.beta === null || settings.value.calm) return;
    bench.tiltLight(e.gamma / 25, (e.beta - 40) / 25);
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
    openDialog(picture.name, '', [
      button('Keep going', () => dialog.close()),
      button('How it works', () => openDialog('How it works',
        'Each symbol on the picture belongs to one bag. Tap a bag to fill the tray, touch a gem to pick it up, then press it onto its symbol. Tap the same bag again to see where its gems go. Pinch or scroll to magnify. Three gems need three free spots in a row.',
        [button('Got it', () => dialog.close())])),
      button('Settings', context.openSettings),
      button('Start this picture over', () => openDialog('Start over?', `This takes all ${kit.placed} gems off ${picture.name}. It can't be undone.`, [
        button('Keep my gems', () => dialog.close()), button('Take them off', startOver),
      ])),
      button('All kits', () => context.go('')),
    ]);
  }

  function startOver(): void {
    dialog.close();
    for (let i = 0; i < picture.cells.length; i++) if (kit.lift(i)) bench.showGem(i);
    holding = 0;
    finished = false;
    refresh();
    void saveNow();
  }

  return {
    pause() {
      if (saveTimer) void saveNow();
      bench.pause();
    },
    resume: () => bench.resume(),
    async close() {
      clearTimeout(hintTimer);
      window.removeEventListener('deviceorientation', onTilt);
      bench.dispose();
      root.remove();
      if (saveTimer) await saveNow();
    },
  };
}
