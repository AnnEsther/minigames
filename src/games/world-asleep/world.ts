import { button, element } from '../../shared/dom';
import type { GameContext } from '../../shared/game';
import { createRng, shuffle } from '../../shared/rng';
import { settings } from '../../shared/settings';
import { Ambience } from './audio/ambience';
import { canSpeak, hush as hushVoice, speak } from './audio/voice';
import { saveComfort, type Comfort } from './core/comfort';
import { EVENING, Hush } from './core/hush';
import { PAINTED, Shuffle, THINGS, withArticle, type Painted } from './core/things';
import { ANSWERS, COMPANY, STILL_AWAKE, TO_THE_LAKE, WORDS, type Company, type Place } from './core/words';
import { Lake } from './render/lake';
import { Museum } from './render/museum';
import type { Scene } from './render/scene';
import { Village } from './render/village';
import { comfortSheet } from './sheet';

/** Seconds for one place to fade into another, each way. */
const CROSSING = 4;
/** Below this the screen counts as off, and drawing stops. */
const UNLIT = 0.012;
const EVERY_THING = Object.values(THINGS).flat();

/** The whole visit: the door, the question, the places, and the dark. It decides when things happen; places only show them. */
export class World {
  private readonly root = element('div', 'game-root wa-root');
  private readonly canvas = element('canvas');
  private readonly paint = this.canvas.getContext('2d', { alpha: false })!;
  private readonly veil = element('div', 'wa-veil');
  private readonly words = element('p', 'wa-words');
  private readonly offer = button('To the lake', () => this.travel('lake'), 'button wa-offer');
  private readonly corner = element('div', 'wa-corner');
  private readonly doorway = element('main', 'wa-door');
  private readonly restPanel = element('div', 'wa-rest');
  private readonly sheet = element('dialog', 'dialog wa-sheet');
  private readonly settleNext = button('Let the next thing rest', () => this.settleOne(), 'button wa-next');
  private readonly resizer = new ResizeObserver(() => this.resize());
  private readonly random = createRng(Date.now());
  private readonly timer: number;

  private hush = new Hush();
  private scene: Scene;
  private place: Place = 'village';
  private company: Company = 'none';
  private ambience: Ambience | null = null;
  private speaks = false;
  inside = false;

  private frame = 0;
  private pending = 0;
  private lastFrame = 0;
  private lastTick = Date.now();
  private hidden = document.hidden;
  /** The screen is off, whether or not it still glows. */
  private dark = false;
  private going: Place | null = null;
  private cover = 0;
  private wakings = 0;
  private visitSeconds = 0;
  private lock: WakeLockSentinel | null = null;

  private lines: string[] = [];
  private untilLine = 0;
  private lineLeft = 0;
  private things = new Shuffle(this.random);
  private thingLeft = 0;
  private untilThing = 0;
  private offered = false;
  private panelTimer = 0;

  constructor(host: HTMLElement, private readonly context: GameContext, private comfort: Comfort) {
    this.scene = this.build('village');
    this.words.setAttribute('aria-live', 'polite');
    this.offer.hidden = this.restPanel.hidden = this.settleNext.hidden = true;
    this.corner.append(button('Leave', () => this.leave()), button('Comfort', () => this.openSheet()));
    this.root.append(this.canvas, this.veil, this.words, this.settleNext, this.offer, this.doorway, this.corner, this.restPanel, this.sheet);
    host.replaceChildren(this.root);
    this.resizer.observe(this.root);
    this.listen();
    this.timer = window.setInterval(() => this.tick(), 1000);
    void canSpeak().then((yes) => (this.speaks = yes));
  }

  // The door

  door(): void {
    this.endNight();
    this.hush = new Hush();
    this.setScene('village');
    this.doorway.className = 'wa-door';
    this.doorway.replaceChildren(
      element('h1', '', 'The World Falls Asleep'), element('p', '', 'A small place to rest. Nothing here needs finishing.'),
      button('Come in', () => this.ask(), 'button primary'), button('Only sound, screen off', () => this.enter('lake', 'none', true)),
    );
    this.doorway.hidden = false;
    this.stirUp();
  }

  private ask(): void {
    this.doorway.className = 'wa-door wa-asking';
    const answers = element('div', 'wa-answers');
    for (const { text, place, company } of ANSWERS) answers.append(button(text, () => this.enter(place, company)));
    const heading = element('h2', '', 'What is keeping you awake tonight?');
    heading.tabIndex = -1;
    const parts: HTMLElement[] = [heading, answers];
    if (this.speaks) {
      const voice = element('label', 'wa-voice');
      const input = element('input');
      input.type = 'checkbox';
      input.checked = this.comfort.spoken;
      input.addEventListener('change', () => this.setComfort({ ...this.comfort, spoken: input.checked }));
      voice.append(input, 'With a quiet voice');
      parts.push(voice);
    }
    parts.push(button('Rather not say', () => this.enter('village', 'none')));
    this.doorway.replaceChildren(...parts);
    heading.focus({ preventScroll: true });
  }

  /** Must run from a tap, so that the browser allows sound. */
  private enter(place: Place, company: Company, soundOnly = false): void {
    this.inside = true;
    this.doorway.hidden = true;
    this.company = company;
    this.hush = new Hush();
    this.wakings = this.visitSeconds = 0;
    this.offered = false;
    this.ambience = new Ambience(this.comfort);
    if (!settings.value.sound && !soundOnly) this.ambience.setSilent(true);
    this.setScene(place, 1);
    this.ambience.setMix(this.scene.mix(this.hush.mood), 1);
    this.context.go('night');
    if (soundOnly) this.restNow();
    // The file for a locked phone is made a little later, when nothing is moving in.
    setTimeout(() => void this.ambience?.prepare(), 6000);
  }

  private leave(): void {
    if (this.inside) this.context.go('');
    else this.context.exit();
  }

  private endNight(): void {
    this.inside = false;
    this.dark = false;
    this.going = null;
    this.cover = 0;
    this.lineLeft = 0;
    this.words.textContent = '';
    this.words.classList.remove('wa-seen');
    this.offer.hidden = this.restPanel.hidden = this.settleNext.hidden = true;
    this.root.classList.remove('wa-dark');
    if (this.sheet.open) this.sheet.close();
    this.ambience?.close();
    this.ambience = null;
    this.letLock();
    hushVoice();
  }

  // Places

  private build(place: Place): Scene {
    if (place === 'museum') return new Museum(() => this.letGo());
    if (place === 'lake') return new Lake(this.company);
    return new Village(() => this.ambience?.puff());
  }

  /** `cover`: 1 begins hidden, and fades in. */
  private setScene(place: Place, cover = 0): void {
    this.place = place;
    this.scene = this.build(place);
    this.root.classList.toggle('wa-museum', place === 'museum');
    this.cover = cover;
    this.lines = [WORDS[place][0]!, ...(this.company === 'none' ? [] : COMPANY[this.company]), ...WORDS[place].slice(1)];
    if (place !== 'museum' && this.company === 'none') this.lines = [this.lines[0]!, this.lines[1]!, ...shuffle(this.lines.slice(2), this.random)];
    this.untilLine = 3;
    this.thingLeft = 0;
    this.untilThing = 14;
    this.offer.hidden = true;
    this.settleNext.hidden = !this.inside || !this.scene.next;
    this.resize();
  }

  private travel(place: Place): void {
    if (this.sheet.open) this.sheet.close();
    if (this.dark) this.stir();
    this.stirUp();
    if (this.going || place === this.place) return;
    this.going = place;
    this.offer.hidden = true;
    this.quietWords();
  }

  private settleOne(): void {
    this.hush.touch();
    const said = this.scene.next?.();
    if (said) this.show(said, 5, false);
  }

  // Time

  /** Once a second, also while the phone is locked if the browser lets it. */
  private tick(): void {
    const now = Date.now();
    const passed = Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (!this.inside || !this.ambience) return;
    this.visitSeconds += passed;
    this.hush.advance(passed);
    const { mood, idle, depth } = this.hush;
    if (this.comfort.quietAfter && idle > this.comfort.quietAfter * 60) {
      this.ambience.fadeAway();
      if (this.ambience.silent) this.letLock();
    }
    if (!this.hidden) this.ambience.setMix(this.scene.mix(mood), mood.sound);
    this.root.classList.toggle('wa-still', idle > 7);
    if (mood.light * (1 - this.cover) < UNLIT && !this.going && depth >= EVENING.listening) this.goDark();
    this.narrate(passed, mood.gap);
    // Someone still touching the village is left there; the lake comes only to those who have let go.
    if (this.place === 'village' && !this.going && !this.dark) {
      if (depth >= EVENING.easing && !this.offered) {
        this.offered = true;
        this.offer.hidden = false;
        this.show(TO_THE_LAKE, 12);
      }
      if (depth >= EVENING.easing + 2 && idle > 40) this.driftToLake();
    }
  }

  /** Drifts to the lake without counting as a touch. */
  private driftToLake(): void {
    this.going = 'lake';
    this.offer.hidden = true;
    this.quietWords();
    this.wake();
  }

  private narrate(passed: number, gap: number): void {
    if (this.lineLeft > 0 && (this.lineLeft -= passed) <= 0) this.quietWords();
    if (this.going || this.ambience!.silent && this.dark) return;
    // With the screen off only a voice can say anything, and before long it stops too.
    if (this.dark && (!this.comfort.spoken || this.hush.mood.stage === 'dark')) return;
    if (this.place === 'museum') this.runMuseum(passed, gap);
    this.untilLine -= passed;
    if (this.untilLine > 0 || this.lineLeft > 0 || !this.lines.length || (this.place === 'museum' && this.thingLeft > 0)) return;
    if (this.place === 'museum' && this.lines.length < WORDS.museum.length) return;
    this.show(this.lines.shift()!, 10);
    this.untilLine = 10 + gap * 1.6;
  }

  private runMuseum(passed: number, gap: number): void {
    if (this.thingLeft > 0) {
      this.thingLeft -= passed;
      if (this.thingLeft <= 0) this.letGo();
      return;
    }
    this.untilThing -= passed;
    if (this.untilThing > 0) return;
    const name = this.things.next(this.dark ? EVERY_THING : PAINTED);
    if (!this.dark) (this.scene as Museum).show(name as Painted);
    this.thingLeft = gap;
    this.show(withArticle(name), gap);
  }

  /** The thing in the alcove goes, and the next is not hurried. */
  private letGo(): void {
    if (this.thingLeft <= 0 && this.place === 'museum' && this.untilThing < 3) return;
    this.thingLeft = 0;
    this.untilThing = 3 + this.hush.mood.gap * 0.25;
    (this.scene as Museum).clear();
    this.quietWords();
  }

  private show(text: string, seconds: number, aloud = true): void {
    this.words.textContent = text;
    this.words.classList.add('wa-seen');
    this.lineLeft = seconds;
    if (aloud && this.comfort.spoken && !this.ambience?.silent) speak(text, this.comfort.voice);
  }

  private quietWords(): void {
    this.lineLeft = 0;
    this.words.classList.remove('wa-seen');
  }

  // Dark

  private restNow(): void {
    if (this.sheet.open) this.sheet.close();
    this.hush.rest();
    this.goDark();
  }

  private goDark(): void {
    if (this.dark) return;
    this.dark = true;
    if (this.sheet.open) this.sheet.close();
    this.going = null;
    this.offer.hidden = true;
    this.root.classList.add('wa-dark');
    this.veil.style.opacity = '1';
    this.quietWords();
    if (this.place === 'museum') (this.scene as Museum).clear();
    void this.ambience?.useFile(true);
    void this.takeLock();
  }

  /** A little light again, for someone who would like to look. */
  private stir(): void {
    this.dark = false;
    this.restPanel.hidden = true;
    this.root.classList.remove('wa-dark');
    this.hush.stir();
    this.letLock();
    void this.ambience?.useFile(false);
    this.wake();
  }

  /** A touch in the dark brings up three quiet choices and nothing else. */
  private showRestPanel(): void {
    const { ambience } = this;
    if (!ambience) return;
    if (this.restPanel.hidden) this.wakings++;
    const parts: HTMLElement[] = [];
    if (this.wakings > 1 && this.visitSeconds > EVENING.dark * 60) parts.push(element('p', '', STILL_AWAKE));
    parts.push(
      button('A little light', () => { if (ambience.silent) ambience.setSilent(false); this.stir(); }),
      button(ambience.silent ? 'Sound on' : 'Sound off', () => { ambience.setSilent(!ambience.silent); this.showRestPanel(); }),
      button('Leave', () => this.leave()),
    );
    this.restPanel.replaceChildren(...parts);
    this.restPanel.hidden = false;
    clearTimeout(this.panelTimer);
    this.panelTimer = window.setTimeout(() => (this.restPanel.hidden = true), parts.length > 3 ? 25_000 : 9000);
  }

  private async takeLock(): Promise<void> {
    if (!this.comfort.awake || this.lock || !('wakeLock' in navigator)) return;
    const lock = await navigator.wakeLock.request('screen').catch(() => null);
    if (this.dark) this.lock = lock;
    else void lock?.release();
  }

  private letLock(): void {
    void this.lock?.release();
    this.lock = null;
  }

  // Being looked at, or not

  hide(): void {
    this.hidden = true;
    this.lock = null;
    void this.ambience?.useFile(true);
  }

  unhide(): void {
    this.hidden = false;
    this.tick();
    if (this.dark) void this.takeLock();
    else void this.ambience?.useFile(false);
    this.wake();
  }

  close(): void {
    this.endNight();
    clearInterval(this.timer);
    clearTimeout(this.panelTimer);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.pending);
    this.resizer.disconnect();
    this.root.remove();
  }

  // Comfort

  private setComfort(comfort: Comfort): void {
    if (this.comfort.spoken && !comfort.spoken) hushVoice();
    this.comfort = comfort;
    void saveComfort(this.context.storage, comfort);
    this.ambience?.setComfort(comfort);
    this.wake();
  }

  private openSheet(): void {
    comfortSheet(this.sheet, this.comfort, {
      change: (c) => this.setComfort(c),
      sound: this.ambience && !this.ambience.silent,
      setSound: (on) => this.ambience?.setSilent(!on),
      speaks: this.speaks,
      ...(this.inside && { go: (place: Place) => this.travel(place), rest: () => this.restNow() }),
    });
    this.sheet.showModal();
  }

  // Touch

  /** Someone is here: controls show, and the frame rate picks up. */
  private stirUp(): void {
    this.hush.touch();
    this.ambience?.stay();
    this.root.classList.remove('wa-still');
    this.wake();
  }

  private listen(): void {
    let from: { id: number; x: number; y: number; moved: number } | null = null;
    this.root.addEventListener('pointerdown', () => this.stirUp(), true);
    this.root.addEventListener('keydown', () => {
      if (this.dark && this.restPanel.hidden) this.showRestPanel();
      this.stirUp();
    }, true);
    this.veil.addEventListener('pointerdown', (e) => {
      if (from) return;
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      this.veil.setPointerCapture(e.pointerId);
    });
    this.veil.addEventListener('pointermove', (e) => {
      if (!from || from.id !== e.pointerId || this.dark) return;
      const dx = e.clientX - from.x;
      from.moved += Math.hypot(dx, e.clientY - from.y);
      from.x = e.clientX;
      from.y = e.clientY;
      if (from.moved < 9) return;
      this.hush.touch();
      this.scene.drag?.(dx);
      this.wake();
    });
    const end = (e: PointerEvent): void => {
      if (from?.id !== e.pointerId) return;
      const { moved } = from;
      from = null;
      if (e.type === 'pointercancel') return;
      if (this.dark) return this.showRestPanel();
      if (moved >= 9 || !this.inside || this.going) return;
      const r = this.root.getBoundingClientRect();
      this.scene.tap(e.clientX - r.left, e.clientY - r.top);
    };
    this.veil.addEventListener('pointerup', end);
    this.veil.addEventListener('pointercancel', end);
  }

  // Drawing

  private resize(): void {
    const width = this.root.clientWidth, height = this.root.clientHeight;
    if (!width || !height) return;
    // Paint is soft, so the finest screens gain nothing from more pixels than this.
    const ratio = Math.min(1.6, devicePixelRatio);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.scene.resize({ width, height, ratio });
    this.draw(performance.now());
    this.wake();
  }

  private wake(): void {
    clearTimeout(this.pending);
    this.frame ||= requestAnimationFrame(this.step);
  }

  private readonly step = (now: number): void => {
    this.frame = 0;
    if (this.hidden || this.dark) return;
    this.draw(now);
    // Fewer pictures a second as the world slows, which also spares the battery.
    const { mood, idle } = this.hush;
    const rate = idle < 8 || this.cover ? 40 : settings.value.calm ? 4 : 7 + 20 * mood.motion;
    this.pending = window.setTimeout(() => (this.frame ||= requestAnimationFrame(this.step)), 1000 / rate - 6);
  };

  private draw(now: number): void {
    const dt = Math.min(0.3, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (this.going) {
      this.cover = Math.min(1, this.cover + dt / CROSSING);
      if (this.cover === 1) {
        const place = this.going;
        this.going = null;
        this.setScene(place, 1);
        setTimeout(() => void this.ambience?.prepare(), 9000);
        return;
      }
    } else this.cover = Math.max(0, this.cover - dt / CROSSING);
    const { mood } = this.hush;
    const light = this.inside ? mood.light : 0.9;
    this.scene.draw(this.paint, dt, settings.value.calm ? 0 : dt * mood.motion, mood);
    this.veil.style.opacity = String(1 - light * this.comfort.brightness * (1 - this.cover));
    this.root.style.setProperty('--glow', String(0.3 + 0.7 * light * this.comfort.brightness));
  }
}
