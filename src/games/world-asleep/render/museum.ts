import { createRng } from '../../../shared/rng';
import type { Mix } from '../audio/layers';
import type { Mood } from '../core/hush';
import type { Painted } from '../core/things';
import { paintThing } from './objects';
import { AMBER, box, canvasOf, glow, grain, line, rough, round, smooth, soft, wash, type Ctx, type Point } from './paint';
import type { Scene, View } from './scene';

/** The painted wall in its own units; the alcove is in the middle. */
const WIDE = 2400, TALL = 1000;
const X = WIDE / 2, SHELF = 640;
/** Seconds a thing takes to appear, and to dissolve. */
const COMING = 3, GOING = 4;

interface Shown { art: HTMLCanvasElement; age: number; leaving: number }

/** A dim room with one lit alcove. Forgotten things rest there one at a time, then drift off as dust. */
export class Museum implements Scene {
  private wall = new Image() as CanvasImageSource;
  private view: View = { width: 1, height: 1, ratio: 1 };
  private scale = 1;
  private shown: Shown[] = [];
  private time = 0;
  private readonly dust = Array.from({ length: 34 }, (_, i) => ({ x: createRng(i + 5)(), y: createRng(i + 90)(), speed: 0.4 + createRng(i + 300)() }));

  constructor(private readonly letGo: () => void) {}

  resize(view: View): void {
    this.view = view;
    this.scale = Math.max(view.height / TALL, view.width / WIDE);
    this.wall = canvasOf(WIDE, TALL, Math.min(1.3, this.scale * view.ratio), paintWall);
  }

  show(name: Painted): void {
    this.shown.push({ art: paintThing(name, Math.min(3, this.scale * this.view.ratio * 1.3)), age: 0, leaving: 0 });
  }

  /** Lets the thing in the alcove dissolve. */
  clear(): void {
    for (const s of this.shown) s.leaving ||= 0.001;
  }

  tap(): void {
    if (this.shown.some((s) => !s.leaving && s.age > 1)) this.letGo();
  }

  next(): string {
    this.letGo();
    return 'It drifts away.';
  }

  mix = (mood: Mood): Mix => ({ rain: 0.4, wind: 0.12, water: 0.2, leaves: 0, fire: 0.35 * mood.sound });

  draw(c: Ctx, dt: number, slow: number, mood: Mood): void {
    this.time += slow;
    const { width, height, ratio } = this.view;
    const s = this.scale * ratio;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0b0c17';
    c.fillRect(0, 0, width * ratio, height * ratio);
    c.setTransform(s, 0, 0, s, (width * ratio) / 2 - X * s, 0);
    // The room is forgotten first, then the alcove; the thing itself stays longest.
    c.globalAlpha = 0.25 + 0.75 * mood.detail;
    c.drawImage(this.wall, 0, 0, WIDE, TALL);
    c.globalAlpha = 1;
    const flicker = 1 + 0.05 * Math.sin(this.time * 1.3) + 0.03 * Math.sin(this.time * 2.9);
    glow(c, X, 470, 430, AMBER, 0.3 * mood.light * flicker);

    for (const it of this.shown) {
      it.age += dt;
      if (it.leaving) it.leaving += dt / GOING;
      const seen = smooth(it.age / COMING) * (1 - smooth(it.leaving));
      const rise = it.leaving ? smooth(it.leaving) * 46 * Math.min(1, slow * 60) : 0;
      const size = 330 * (1 + it.leaving * 0.05);
      const y = SHELF - 172 - rise + Math.sin(this.time * 0.5) * 3;
      c.globalAlpha = seen * 0.45 * (1 - it.leaving);
      c.fillStyle = '#07070f';
      c.fill(round(X, SHELF - 8, 112, 13));
      c.globalAlpha = seen;
      c.drawImage(it.art, X - size / 2, y - size / 2, size, size);
      c.globalAlpha = 1;
      if (it.leaving) this.drawDust(c, it.leaving, y);
    }
    this.shown = this.shown.filter((it) => it.leaving < 1);
  }

  private drawDust(c: Ctx, t: number, y: number): void {
    const fade = Math.sin(Math.min(1, t) * Math.PI) * 0.3;
    c.fillStyle = `rgba(214,190,150,${fade})`;
    for (const d of this.dust) c.fill(round(X + (d.x - 0.5) * (230 + 160 * t), y + (d.y - 0.5) * 220 - t * 90 * d.speed, 2.2));
  }
}

function paintWall(c: Ctx): void {
  const random = createRng(6);
  wash(c, rough(box(-20, -20, WIDE + 40, TALL + 40), random), '#23253a', [0, 0, WIDE, TALL], random, { pools: 40, strength: 0.16 });
  // Shelves of things nobody needs to look at.
  for (const side of [-1, 1]) for (let bay = 0; bay < 3; bay++) {
    const left = X + side * (450 + bay * 300) - 130;
    wash(c, rough(box(left - 14, 120, 288, 760), random, 3), '#3a2d2b', [left, 120, 288, 760], random);
    for (let row = 0; row < 5; row++) {
      const top = 140 + row * 146;
      wash(c, rough(box(left, top, 260, 128), random, 2), '#151525', [left, top, 260, 128], random);
      for (let x = left + 8; x < left + 236;) {
        const w = 13 + random() * 19, h = 56 + random() * 50;
        const color = ['#4a3b45', '#3c4a48', '#5b4a3a', '#3d4058', '#4f4038'][Math.floor(random() * 5)]!;
        if (random() < 0.12) wash(c, soft([[x, top + 126], [x + 6, top + 80], [x + 26, top + 66], [x + 46, top + 80], [x + 52, top + 126]]), '#5c5648', [x, top + 60, 52, 66], random);
        else if (random() < 0.9) wash(c, rough(box(x, top + 127 - h, w, h), random, 1), color, [x, top, w, 127], random, { pools: 4 });
        x += w + (random() < 0.1 ? 40 : 2);
      }
    }
  }
  // The alcove.
  const arch = (w: number, top: number, bottom: number): Point[] => {
    const curve: Point[] = Array.from({ length: 15 }, (_, i) => [X - Math.cos((i / 14) * Math.PI) * w, top + w - Math.sin((i / 14) * Math.PI) * w]);
    return [[X - w, bottom], ...curve, [X + w, bottom]];
  };
  wash(c, rough(arch(250, 150, 890), random, 2), '#4a4250', [X - 250, 150, 500, 740], random, { pools: 18 });
  for (let i = 0; i < 13; i++) {
    const a = (i / 12) * Math.PI;
    line(c, [[X - Math.cos(a) * 214, 400 - Math.sin(a) * 214], [X - Math.cos(a) * 248, 400 - Math.sin(a) * 248]], 2.5, 'rgba(12,12,24,.45)');
  }
  wash(c, rough(arch(212, 190, 650), random, 2), '#171627', [X - 212, 190, 424, 460], random, { pools: 14 });
  const warm = c.createRadialGradient(X, 470, 20, X, 470, 260);
  warm.addColorStop(0, 'rgba(176,118,66,.42)');
  warm.addColorStop(1, 'rgba(176,118,66,0)');
  c.save();
  c.clip(rough(arch(210, 192, 650), createRng(1), 0));
  c.fillStyle = warm;
  c.fillRect(X - 260, 190, 520, 470);
  c.restore();
  wash(c, soft([[X - 262, SHELF - 6], [X - 200, SHELF - 16], [X + 200, SHELF - 16], [X + 262, SHELF - 6], [X + 262, SHELF + 26], [X, SHELF + 32], [X - 262, SHELF + 26]]), '#5a4433', [X - 262, SHELF - 16, 524, 50], random);
  wash(c, rough(box(X - 205, SHELF + 34, 410, 230), random, 2), '#34303f', [X - 205, SHELF, 410, 260], random);
  // Moss has moved in.
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI, x = X - Math.cos(a) * 244, y = 400 - Math.sin(a) * 244, s = 9 + random() * 20;
    wash(c, soft([[x - s, y], [x, y - s * 0.6], [x + s, y], [x, y + s * 0.8]]), '#3e4d3b', [x - s, y - s, s * 2, s * 2], random, { pools: 3, edge: 0.15 });
  }
  wash(c, rough(box(-20, 900, WIDE + 40, 140), random, 3), '#1c1a29', [0, 900, WIDE, 120], random, { pools: 24 });
  grain(c, WIDE, TALL, random);
}
