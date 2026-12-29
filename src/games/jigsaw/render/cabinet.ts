import { button, element } from '../../../shared/dom';
import type { Cut } from '../core/cut';
import type { Drawers, DrawerSpot } from '../core/drawers';
import { drawPiece } from './shapes';

/** How long a finger rests on a piece before lifting it, so that swiping can still scroll the drawer. */
const HOLD = 200;

export interface CabinetEvents {
  /** A piece is dragged out of the open drawer. Returns whether that is possible now. */
  lift(piece: number, x: number, y: number, touch: boolean): boolean;
  move(x: number, y: number): void;
  drop(): void;
  cancel(): void;
}

/** The numbered drawers above the table, and what lies in the open one. */
export class Cabinet {
  readonly tabs = element('nav', 'js-tabs');
  readonly panel = element('div', 'js-drawer');
  /** The piece in hand while it is over the drawers, where the table can't show it. */
  readonly ghost = element('canvas', 'js-ghost');
  private readonly fronts: { front: HTMLButtonElement; count: HTMLElement }[];
  private readonly items = new Map<number, HTMLElement>();
  private open = -1;
  private shown = -1;
  private standsOut: ((piece: number) => boolean) | null = null;
  private press: { piece: number; id: number; x: number; y: number; touch: boolean; timer: number; lifted: boolean } | null = null;

  constructor(private readonly drawers: Drawers, private readonly picture: HTMLCanvasElement, private readonly cut: Cut, private readonly events: CabinetEvents) {
    this.tabs.setAttribute('aria-label', 'Sorting drawers');
    this.fronts = drawers.lists.map((_, i) => {
      const front = button('', () => {}, 'js-front');
      // Browsers swallow the click of a tap that follows a swipe, such as dropping a piece here. So clicks only count
      // when they come without a pointer, from a keyboard or a screen reader.
      let pressed = -1;
      front.addEventListener('pointerdown', (e) => (pressed = e.button ? -1 : e.pointerId));
      front.addEventListener('pointerup', (e) => {
        const r = front.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
        if (pressed === e.pointerId && inside) this.toggle(i);
        pressed = -1;
      });
      front.addEventListener('pointercancel', () => (pressed = -1));
      front.addEventListener('click', (e) => e.detail || this.toggle(i));
      const count = element('small');
      front.append(element('b', '', String(i + 1)), count);
      this.tabs.append(front);
      return { front, count };
    });
    this.panel.hidden = this.ghost.hidden = true;
    const { panel } = this;
    panel.addEventListener('pointerdown', this.onDown);
    panel.addEventListener('pointermove', this.onMove);
    panel.addEventListener('pointerup', this.onUp);
    panel.addEventListener('pointercancel', this.onCancel);
    panel.addEventListener('contextmenu', (e) => e.preventDefault());
    // Once a piece is lifted, the finger moves it instead of scrolling.
    panel.addEventListener('touchmove', (e) => this.press?.lifted && e.preventDefault(), { passive: false });
    panel.addEventListener('wheel', (e) => {
      if (this.isColumn || e.deltaX) return;
      e.preventDefault();
      panel.scrollLeft += e.deltaY;
    }, { passive: false });
    this.refresh();
  }

  /** Shows what is in the drawers now. */
  refresh(): void {
    this.fronts.forEach(({ front, count }, i) => {
      const { length } = this.drawers.lists[i]!;
      count.textContent = length ? String(length) : '';
      front.setAttribute('aria-label', `Drawer ${i + 1}, ${length === 1 ? '1 piece' : `${length} pieces`}`);
      front.setAttribute('aria-expanded', String(i === this.open));
    });
    const { panel } = this;
    panel.hidden = this.open < 0;
    if (panel.hidden) return;
    const { scrollLeft, scrollTop } = panel;
    const list = this.drawers.lists[this.open]!;
    panel.replaceChildren(...(list.length ? list.map((piece) => this.item(piece)) : [element('p', '', `Drawer ${this.open + 1} is empty. Drag pieces here to sort them.`)]));
    for (const piece of list) this.item(piece).classList.remove('js-lifted');
    if (this.shown === this.open) [panel.scrollLeft, panel.scrollTop] = [scrollLeft, scrollTop];
    else panel.scrollLeft = panel.scrollTop = 0;
    this.shown = this.open;
  }

  /** The place in the drawers at a point on the screen. */
  spotAt(x: number, y: number, holding: number): DrawerSpot | null {
    const over = (el: HTMLElement): boolean => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    };
    const drawer = this.fronts.findIndex(({ front }) => over(front));
    if (drawer >= 0) return { drawer, index: this.drawers.lists[drawer]!.filter((p) => p !== holding).length };
    if (this.open < 0 || !over(this.panel)) return null;
    const others = this.drawers.lists[this.open]!.filter((p) => p !== holding);
    let index = others.length, nearest = Infinity;
    others.forEach((piece, i) => {
      const r = this.item(piece).getBoundingClientRect();
      const dx = x - (r.left + r.right) / 2, dy = y - (r.top + r.bottom) / 2;
      const off = Math.hypot(dx, dy);
      if (off >= nearest) return;
      nearest = off;
      index = i === others.length - 1 && (dx > r.width / 2 || dy > r.height / 2) ? i + 1 : i;
    });
    return { drawer: this.open, index };
  }

  /** Marks where the piece in hand would go, and shows it there. */
  aim(piece: number, spot: DrawerSpot | null, x = 0, y = 0): void {
    this.fronts.forEach(({ front }, i) => front.classList.toggle('js-aimed', i === spot?.drawer));
    const before = spot && spot.drawer === this.open ? this.drawers.lists[this.open]!.filter((p) => p !== piece)[spot.index] : undefined;
    for (const [p, item] of this.items) item.classList.toggle('js-before', p === before);
    const { ghost } = this;
    if (spot && ghost.hidden) drawPiece(ghost, this.picture, this.cut, piece);
    ghost.hidden = !spot;
    if (spot) ghost.style.translate = `${x}px ${y}px`;
  }

  /** Dims every piece that doesn't stand out, or none. */
  markOnly(standsOut: ((piece: number) => boolean) | null): void {
    this.standsOut = standsOut;
    for (const [piece, item] of this.items) item.classList.toggle('js-dim', !!standsOut && !standsOut(piece));
  }

  close(): void {
    this.open = this.shown = -1;
    this.refresh();
  }

  /** Forgets a drag in progress. */
  release(): void {
    clearTimeout(this.press?.timer);
    this.press = null;
  }

  private toggle(drawer: number): void {
    if (this.press) return;
    this.open = this.open === drawer ? -1 : drawer;
    this.refresh();
  }

  private item(piece: number): HTMLElement {
    let item = this.items.get(piece);
    if (!item) {
      item = element('div', 'js-item');
      item.dataset.piece = String(piece);
      const canvas = element('canvas');
      drawPiece(canvas, this.picture, this.cut, piece);
      item.append(canvas);
      item.classList.toggle('js-dim', !!this.standsOut && !this.standsOut(piece));
      this.items.set(piece, item);
    }
    return item;
  }

  /** On short screens the open drawer is a column beside the table, scrolling down instead of sideways. */
  private get isColumn(): boolean {
    return getComputedStyle(this.panel).touchAction === 'pan-y';
  }

  private readonly onDown = (e: PointerEvent): void => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('.js-item');
    if (e.button || this.press || !item) return;
    const touch = e.pointerType !== 'mouse';
    this.press = {
      piece: Number(item.dataset.piece), id: e.pointerId, x: e.clientX, y: e.clientY, touch, lifted: false,
      timer: touch ? window.setTimeout(() => this.lift(), HOLD) : 0,
    };
  };

  private lift(): void {
    const { press } = this;
    if (!press || press.lifted) return;
    clearTimeout(press.timer);
    if (!this.events.lift(press.piece, press.x, press.y, press.touch)) return this.release();
    press.lifted = true;
    this.panel.setPointerCapture(press.id);
    // The piece stays in the page until it is put down: removing it would end the touch.
    this.items.get(press.piece)!.classList.add('js-lifted');
  }

  private readonly onMove = (e: PointerEvent): void => {
    const { press } = this;
    if (press?.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
    if (!press.lifted && (press.touch ? (this.isColumn ? dx : dy) > 8 : Math.max(dx, dy) > 3)) this.lift();
    if (this.press?.lifted) this.events.move(e.clientX, e.clientY);
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (this.press?.id !== e.pointerId) return;
    const { lifted } = this.press;
    this.release();
    if (lifted) this.events.drop();
  };

  private readonly onCancel = (e: PointerEvent): void => {
    if (this.press?.id !== e.pointerId) return;
    const { lifted } = this.press;
    this.release();
    if (lifted) this.events.cancel();
  };
}
