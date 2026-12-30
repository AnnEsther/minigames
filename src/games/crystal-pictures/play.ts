import { formatTime, PlayClock } from '../../shared/clock';
import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { createRng } from '../../shared/rng';
import { settings } from '../../shared/settings';
import { sound } from '../../shared/sound';
import { keepStorage } from '../../shared/storage';
import { Kit, SYMBOLS, type Picture } from './core/kit';
import { ACCURACY_GOAL, score, starText, timeGoal, type Result } from './core/score';
import { pullOnScreen, TrayLean } from './core/tilt';
import { Tray } from './core/tray';
import { packGems, pictureRevision, unpackGems, type Progress, type SavedKit } from './progress';
import { Workbench } from './render/workbench';
import { openShimmer } from './shimmer';

/** Gems one dab of wax can pick up before the pen stops gripping. */
const WAX = 45;
const POUR = 40;
/** On touch screens the pen reaches out above the finger, so the finger never hides the spot. */
const REACH = 62;
const WIDE_PEN = 3;
/** Milliseconds to hold still over a spot before the gem sticks, after a short pause so passing over does nothing. */
const HOLD = 275;
const HOLD_DELAY = 65;
/** Asked at most once per visit; the browser remembers the answer. */
let askedForTilt = false;

const WAX_HELP = `The pen has no grip of its own: a dab of pink wax on its tip makes gems cling to it. Each gem takes a little wax along, so after about ${WAX} gems the tip is bare. Tap the block of wax beside the tray to dip the pen again. The bar under the block shows how much is left.`;
const GLUE_HELP = 'The picture itself is covered in much stronger glue, which is what the film protected. When you hold a gem in place, the glue wins over the wax and the pen comes away empty. The glue never runs out, and a gem lifted off with the tweezers can be replaced.';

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
  let wrong = saved?.wrong ?? kit.mistakes().length;
  let holding = 0;
  let saveTimer = 0;
  let hintTimer = 0;
  let deleted = false;

  const root = element('div', 'game-root cp-root');
  const bar = element('header', 'game-bar');
  const count = element('span', 'cp-count');
  const title = element('div', 'game-title');
  const time = element('span', 'game-time');
  title.append(element('h1', '', picture.name), time);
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
  const turnPen = button('', () => {
    bench.hand.upright = !bench.hand.upright;
    refresh();
  });
  const tweezers = button('Tweezers', () => setTool(bench.hand.tool === 'pen' ? 'tweezers' : 'pen'));
  const overview = button('Zoom out', () => bench.zoomOut());
  tools.append(shake, penWidth, turnPen, tweezers, overview);
  const dialog = element('dialog', 'dialog');
  const ring = element('div', 'cp-hold');
  ring.hidden = true;
  ring.style.setProperty('--time', `${HOLD}ms`);
  ring.style.setProperty('--delay', `${HOLD_DELAY}ms`);
  const bagButtons = picture.colors.map((c, i) => {
    const bag = button('', () => openBag(i), 'cp-bag');
    const gem = element('span', 'cp-gem', SYMBOLS[i]);
    gem.style.setProperty('--gem', c.hex);
    bag.append(gem, element('span', 'cp-left'));
    bags.append(bag);
    return bag;
  });
  root.append(bar, hint, boardArea, bags, trayArea, tools, ring, dialog);
  const waxGauge = element('div', 'cp-wax');
  const waxLevel = element('span', 'cp-wax-level');
  waxLevel.append(element('span'));
  waxGauge.append('Wax', waxLevel);
  waxGauge.setAttribute('role', 'img');
  trayArea.append(waxGauge);
  host.replaceChildren(root);

  const bench = new Workbench(root, boardArea, trayArea, kit, tray, () => settings.value.calm, !peeled);
  const stopFollowing = settings.follow((s) => bench.setDark(s.dark));
  // A kit begun before there was a clock is counted as if it went at the pace of the goal.
  const clock = new PlayClock(saved?.seconds ?? timeGoal(kit.placed), () => peeled && !finished && color >= 0, (s) => (time.textContent = formatTime(s)), saveSoon);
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
  startSensors();
  root.addEventListener('click', askForTilt);

  // Saving and messages

  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    saveTimer = 0;
    return progress.save(picture.id, { revision: pictureRevision(picture), gems: packGems(kit), color, wax, peeled, finished, seconds: clock.seconds, wrong });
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
    const missing = kit.missingCounts();
    bagButtons.forEach((bag, i) => {
      const left = missing[i]!;
      bag.lastElementChild!.textContent = left ? String(left) : '✓';
      bag.setAttribute('aria-pressed', String(i === color));
      bag.setAttribute('aria-label', `${SYMBOLS[i]}: ${picture.colors[i]!.name}, ${left} to place`);
      bag.title = picture.colors[i]!.name;
    });
    penWidth.textContent = bench.hand.tips === 1 ? 'Pen: 1 gem' : 'Pen: 3 gems';
    turnPen.hidden = bench.hand.tips === 1;
    turnPen.textContent = bench.hand.upright ? 'Column ↕' : 'Row ↔';
    turnPen.setAttribute('aria-label', bench.hand.upright ? 'Pen sets gems in a column. Turn it to a row.' : 'Pen sets gems in a row. Turn it to a column.');
    tweezers.setAttribute('aria-pressed', String(bench.hand.tool === 'tweezers'));
    const { hand } = bench;
    hand.gems = holding;
    hand.color = picture.colors[color]?.hex ?? '#fff';
    hand.wax = wax / WAX;
    bench.looseColor = hand.color;
    waxLevel.firstElementChild!.setAttribute('style', `width: ${hand.wax * 100}%`);
    waxGauge.classList.toggle('cp-wax-low', wax < 6);
    waxGauge.setAttribute('aria-label', `Wax on the pen: ${Math.round(hand.wax * 100)}%`);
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
      if (!kit.placed) say(`Look for ${SYMBOLS[i]} on the picture. Pick up a gem, then hold it over a matching spot until it sticks.`);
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
      for (let i = 0; i < holding; i++) tray.putBack(at.x + i - (bench.hand.tips - 1) / 2, at.y);
      holding = 0;
      sound.pick();
      return refresh();
    }
    if (!wax) {
      bench.dab();
      say('The pen has lost its grip. Press it into the pink wax.');
      void progress.firstTime('wax').then((first) => first && root.isConnected && !dialog.open && openDialog('Out of wax', WAX_HELP, [button('Got it', () => dialog.close())]));
      return;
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

  /** What the held gems are over. Each has a place on the pen, in spots from the pointer. */
  function targets(x: number, y: number): { spot: number; x: number; y: number }[] {
    const at = bench.boardPoint(x, y);
    const { tips, upright } = bench.hand;
    return Array.from({ length: holding }, (_, i) => {
      const along = i - (tips - 1) / 2;
      const p = { x: at.x + (upright ? 0 : along), y: at.y + (upright ? along : 0) };
      return { ...p, spot: kit.spotAt(p.x, p.y) };
    });
  }

  /** Gems stick only after being held in place, so there is time to see where they will go. */
  let hold: { x: number; y: number; timer: number } | null = null;
  let stuck = false;

  function cancelHold(): void {
    if (hold) clearTimeout(hold.timer);
    hold = null;
    ring.hidden = true;
  }

  /** Previews the gems under the pen and, while `pressing`, runs the countdown. */
  function hover(x: number, y: number, pressing: boolean): void {
    if (!holding || stuck || bench.zoneAt(x, y) !== 'board') {
      cancelHold();
      return bench.aim([]);
    }
    // A trembling finger on small spots should not start the wait again.
    if (hold && pressing && Math.hypot(x - hold.x, y - hold.y) < Math.max(9, bench.spotSize * 0.45)) return;
    cancelHold();
    const over = targets(x, y);
    const free = over.filter((t) => kit.canPlace(t.spot)).map((t) => t.spot);
    bench.aim(free, over.find((t) => t.spot >= 0)?.spot);
    if (!free.length || !pressing) return;
    hold = { x, y, timer: window.setTimeout(() => { cancelHold(); stuck = true; press(x, y); }, HOLD_DELAY + HOLD) };
    showRing(x, y, free);
  }

  /** The countdown sits beside the finger and repeats the printed symbols, which the finger hides. */
  function showRing(x: number, y: number, spots: number[]): void {
    const chips = element('span', 'cp-chips');
    chips.classList.toggle('cp-upright', bench.hand.upright);
    for (const spot of spots) {
      const chip = element('span', 'cp-gem', SYMBOLS[picture.cells[spot]!]);
      chip.style.setProperty('--gem', picture.colors[color]!.hex);
      chips.append(chip);
    }
    const area = root.getBoundingClientRect(), board = boardArea.getBoundingClientRect();
    const away = 62 + (bench.hand.tips > 1 ? bench.spotSize : 0);
    const left = x - away - 40 > board.left ? x - away : x + away;
    ring.style.left = `${left - area.left}px`;
    ring.style.top = `${Math.max(board.top + 44, y - 58) - area.top}px`;
    // A fresh element starts its animation from the beginning.
    ring.replaceChildren(element('span', 'cp-fill'), chips);
    ring.hidden = false;
  }

  function press(x: number, y: number): void {
    const over = targets(x, y);
    const done: number[] = [];
    let kept = 0;
    for (const at of over) {
      const { spot } = at;
      if (spot >= 0 && kit.place(spot, color, at.x - Math.floor(at.x) - 0.5, at.y - Math.floor(at.y) - 0.5, random() * 6.28)) {
        done.push(spot);
        if (picture.cells[spot] !== color) wrong++;
      }
      else kept++;
    }
    bench.aim([]);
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
    const result = score(kit.total, wrong, clock.seconds);
    finished = true;
    holding = 0;
    const recorded = progress.record(picture.id, result);
    void saveNow();
    keepStorage();
    refresh();
    bench.hand.visible = false;
    root.classList.remove('cp-hand');
    bench.celebrate();
    sound.win();
    say('');
    window.setTimeout(async () => {
      const record = await recorded;
      if (!root.isConnected || !finished) return;
      openDialog('Finished!', resultView(result, record), [
        button('Admire it', () => dialog.close()), button('Make a shimmer GIF', shimmer), button('All kits', () => context.go('')),
      ]);
    }, settings.value.calm ? 300 : 3800);
  }

  function resultView(result: Result, record: Result): HTMLElement[] {
    const stars = element('p', 'stars cp-stars', starText(result.stars));
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', `${result.stars} of 3 stars`);
    const list = element('ul', 'cp-result');
    const goals: [boolean, string, string][] = [
      [true, 'Finished', `${kit.total} gems`],
      [result.accuracy >= ACCURACY_GOAL, `Accuracy ${result.accuracy}%`, `Goal ${ACCURACY_GOAL}%`],
      [result.seconds <= timeGoal(kit.total), `Time ${formatTime(result.seconds)}`, `Goal ${formatTime(timeGoal(kit.total))}`],
    ];
    for (const [met, what, goal] of goals) {
      const row = element('li');
      row.append(element('span', 'stars', met ? '★' : '☆'), element('strong', '', what), element('span', '', goal));
      list.append(row);
    }
    return [stars, list, element('p', '', record.seconds < result.seconds ? `Your best time is ${formatTime(record.seconds)}.` : 'This is your best time so far.')];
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
    if (tips > 1) say('This pen lifts up to three gems and sets them in a row or a column.');
    refresh();
  }

  // Pointer: one finger or the mouse works the pen, two fingers move and magnify the picture

  const fingers = new Map<number, { x: number; y: number }>();
  let gesture: 'pen' | 'look' | 'pinch' | null = null;
  let start = { x: 0, y: 0 };
  let moved = 0;
  /** Whether the device reports its tilt, which then moves the light instead of the pointer. */
  let tilting = false;
  const trayLean = new TrayLean();
  let lastShake = 0;

  function stop(e: Event): void {
    e.preventDefault();
  }

  /** Where the pen tip is for a pointer position. */
  function tipFor(e: PointerEvent): { x: number; y: number } {
    const away = e.pointerType === 'touch' && gesture === 'pen' ? Math.min(REACH + (bench.hand.tips > 1 && bench.hand.upright ? bench.spotSize : 0), Math.max(0, moved - 8)) : 0;
    return { x: e.clientX, y: e.clientY - away };
  }

  function moveHand(e: PointerEvent): { x: number; y: number } {
    const tip = tipFor(e);
    Object.assign(bench.hand, tip, { visible: peeled && !finished });
    root.classList.toggle('cp-hand', bench.hand.visible);
    hover(tip.x, tip.y, gesture === 'pen');
    return tip;
  }

  function onDown(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start = { x: e.clientX, y: e.clientY };
    const zone = bench.zoneAt(e.clientX, e.clientY);
    if (fingers.size === 2) {
      gesture = 'pinch';
      cancelHold();
      bench.aim([]);
      return;
    }
    if (fingers.size > 2) return;
    moved = 0;
    stuck = false;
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
    if (!tilting) bench.tiltLight(((e.clientX - rect.left) / rect.width) * 2 - 1, ((e.clientY - rect.top) / rect.height) * 2 - 1);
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
    const early = !!hold;
    release(e);
    if (was === 'pinch') return;
    if (was === 'look' && moved <= 6) {
      if (!peeled) peel();
      else if (bench.hand.tool === 'tweezers') liftGem(tip.x, tip.y);
      else if (!finished && !holding) say(color < 0 ? 'Tap a bag to pour its gems into the tray.' : 'The pen is empty. Pick up a gem from the tray.');
    } else if (early) say('Keep holding until the ring is full.');
    if (e.pointerType === 'touch') {
      if (!holding) bench.hand.visible = false;
    } else hover(tip.x, tip.y, false);
    bench.wake();
  }

  function onCancel(e: PointerEvent): void {
    release(e);
    bench.aim([]);
  }

  function release(e: PointerEvent): void {
    fingers.delete(e.pointerId);
    cancelHold();
    stuck = false;
    // After a pinch, the finger still down should not start drawing.
    if (!fingers.size) gesture = null;
  }

  function onLeave(e: PointerEvent): void {
    if (e.pointerType === 'touch' || fingers.size) return;
    bench.hand.visible = false;
    bench.aim([]);
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    cancelHold();
    bench.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    hover(e.clientX, e.clientY, gesture === 'pen');
  }

  function onTilt(e: DeviceOrientationEvent): void {
    if (e.gamma === null || e.beta === null) return;
    tilting = !settings.value.calm;
    if (!tilting) return bench.lean({ x: 0, y: 0.5 }, { x: 0, y: 0 });
    const pull = pullOnScreen(e.beta, e.gamma, screen.orientation?.angle ?? 0);
    bench.lean(pull, trayLean.update(pull, performance.now()));
  }

  /** Shaking the phone shakes the tray. */
  function onMotion(e: DeviceMotionEvent): void {
    const { x, y, z } = e.acceleration ?? {};
    const now = performance.now();
    if (Math.hypot(x ?? 0, y ?? 0, z ?? 0) < 14 || now - lastShake < 700 || color < 0 || finished || dialog.open) return;
    lastShake = now;
    shakeTray();
  }

  function startSensors(): void {
    window.addEventListener('deviceorientation', onTilt);
    window.addEventListener('devicemotion', onMotion);
  }

  function stopSensors(): void {
    window.removeEventListener('deviceorientation', onTilt);
    window.removeEventListener('devicemotion', onMotion);
  }

  /** iPhones and iPads share their tilt only after asking, and only in answer to a tap. */
  function askForTilt(): void {
    type Asking = { requestPermission?: () => Promise<string> };
    const [tilt, motion] = [window.DeviceOrientationEvent, window.DeviceMotionEvent] as unknown as (Asking | undefined)[];
    if (askedForTilt || settings.value.calm || !tilt?.requestPermission) return;
    askedForTilt = true;
    // One question covers both, as long as both are requested by the same tap.
    void Promise.allSettled([tilt.requestPermission(), motion?.requestPermission?.()]).then(() => {
      if (!root.isConnected) return;
      stopSensors();
      startSensors();
    });
  }

  // Dialogs

  function openDialog(heading: string, body: string | HTMLElement[], actions: HTMLButtonElement[]): void {
    const list = element('div', 'actions');
    actions[0]!.classList.add('primary');
    list.append(...actions);
    dialog.replaceChildren(element('h2', '', heading), ...(typeof body !== 'string' ? body : body ? [element('p', '', body)] : []), list);
    if (!dialog.open) dialog.showModal();
  }

  function openMenu(): void {
    openDialog(picture.name, '', [
      button('Keep going', () => dialog.close()),
      button('How it works', () => openDialog('How it works', [
        element('p', '', 'Each symbol on the picture belongs to one bag. Tap a bag to fill the tray, touch a gem to pick it up, then hold it over its symbol until the ring fills. Tap the same bag again to see where its gems go. Pinch or scroll to magnify. Tilt your phone to slide the gems and make the picture sparkle.'),
        element('h3', '', 'Wax and glue'), element('p', '', WAX_HELP), element('p', '', GLUE_HELP),
        element('h3', '', 'Stars'),
        element('p', '', `One for finishing, one for an accuracy of ${ACCURACY_GOAL}% or better, and one for finishing within ${formatTime(timeGoal(kit.total))}. Every gem stuck on the wrong symbol lowers your accuracy, even if you replace it. The clock stops while the menu is open or you take a break.`),
      ], [button('Got it', () => dialog.close())])),
      ...(kit.placed ? [button('Make a shimmer GIF', shimmer)] : []),
      button('Settings', context.openSettings),
      button('Start this picture over', () => openDialog('Start over?', `This takes all ${kit.placed} gems off ${picture.name} and sets the clock back to zero. It can't be undone. Your best result stays.`, [
        button('Keep my gems', () => dialog.close()), button('Take them off', startOver),
      ])),
      ...(picture.id.startsWith('my-') ? [button('Delete this picture', () => openDialog('Delete this picture?', `This removes ${picture.name} and its ${kit.placed} placed gems. It can't be undone.`, [
        button('Keep it', () => dialog.close()), button('Delete it', () => void deletePicture()),
      ]))] : []),
      button('All kits', () => context.go('')),
    ]);
  }

  function shimmer(): void {
    dialog.close();
    openShimmer(root, bench, picture.name);
  }

  async function deletePicture(): Promise<void> {
    clearTimeout(saveTimer);
    saveTimer = 0;
    deleted = true;
    await progress.removePicture(picture.id);
    context.go('');
  }

  function startOver(): void {
    dialog.close();
    for (let i = 0; i < picture.cells.length; i++) if (kit.lift(i)) bench.showGem(i);
    holding = 0;
    wrong = 0;
    finished = false;
    clock.reset();
    refresh();
    void saveNow();
  }

  return {
    pause() {
      cancelHold();
      if (!deleted && (saveTimer || (peeled && !finished))) void saveNow();
      bench.pause();
    },
    resume: () => bench.resume(),
    async close() {
      clearTimeout(hintTimer);
      cancelHold();
      stopSensors();
      stopFollowing();
      bench.dispose();
      root.remove();
      if (!deleted && (saveTimer || (peeled && !finished))) await saveNow();
      clock.stop();
    },
  };
}
