import type { Rng } from '../../../shared/rng';
import type { Pull } from './tilt';

/** Inside of the tray, measured in gem widths. */
export const TRAY_WIDTH = 13;
export const GROOVES = 6;
export const GROOVE_STEP = 1.14;
export const TRAY_HEIGHT = GROOVES * GROOVE_STEP;

export interface LooseGem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  /** 1 is flat side down, ready to pick up; 0 is upside down. */
  up: number;
  targetUp: 0 | 1;
}

/** A lean below this leaves gems where they are: friction holds them. */
const GRIP = 0.1;
/** Rolling up or down over the ridges takes more. */
const RIDGE_GRIP = 0.35;
const GRAVITY = 70;

/** Gems slower than this, in widths per second, only tremble against each other. */
const TREMBLE = 0.4;

const past = (lean: number, grip: number): number => (Math.abs(lean) > grip ? (lean - Math.sign(lean) * grip) * GRAVITY : 0);

/**
 * Loose gems in a grooved tray. They slide, bump into each other and settle into the grooves. The pen
 * only lifts gems lying face up; shaking the tray turns the others over.
 */
export class Tray {
  gems: LooseGem[] = [];
  /** Which way the tray leans. */
  pull: Pull = { x: 0, y: 0 };
  private nextId = 0;
  /** Seconds since anything moved noticeably. */
  private still = 0;

  constructor(private readonly random: Rng) {}

  pour(count: number): void {
    this.still = 0;
    for (let i = 0; i < count; i++) {
      const up = this.random() < 0.6 ? 1 : 0;
      this.gems.push({
        id: this.nextId++, x: 1 + this.random() * 3.5, y: TRAY_HEIGHT * (0.2 + this.random() * 0.6),
        vx: 4 + this.random() * 22, vy: (this.random() - 0.5) * 12, turn: this.random() * 7, up, targetUp: up,
      });
    }
  }

  empty(): void {
    this.gems = [];
  }

  shake(): void {
    this.still = 0;
    for (const g of this.gems) {
      g.vx += (this.random() - 0.5) * 26;
      g.vy += (this.random() - 0.5) * 16;
      if (g.targetUp === 0 && this.random() < 0.75) g.targetUp = 1;
    }
  }

  /** Advances the movement. Returns whether anything is still moving. */
  step(dt: number): boolean {
    const slow = Math.exp(-5 * dt);
    let moving = false;
    const slideX = past(this.pull.x, GRIP), slideY = past(this.pull.y, RIDGE_GRIP);
    const sliding = slideX !== 0 || slideY !== 0;
    const hold = slideY ? 12 : 90;
    const before = this.gems.map((g) => ({ x: g.x, y: g.y }));
    for (const g of this.gems) {
      const groove = Math.max(0, Math.min(GROOVES - 1, Math.floor(g.y / GROOVE_STEP)));
      const pull = (groove + 0.5) * GROOVE_STEP - g.y;
      g.vx += slideX * dt;
      g.vy += (pull * hold + slideY) * dt;
      g.vx *= slow;
      g.vy *= Math.exp(-9 * dt);
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      const flip = g.targetUp - g.up;
      g.up = Math.abs(flip) < 0.02 ? g.targetUp : g.up + flip * Math.min(1, 10 * dt);
      if (g.up !== g.targetUp || (!sliding && Math.abs(g.vx) + Math.abs(g.vy) > 0.12)) moving = true;
    }
    for (let pass = 0; pass < 3; pass++) this.separate(slideY ? 1 : 0.35);
    if (dt <= 0) return moving;
    let fastest = 0;
    this.gems.forEach((g, i) => {
      const vx = (g.x - before[i]!.x) / dt, vy = (g.y - before[i]!.y) / dt;
      g.turn += vx * dt * 0.5;
      fastest = Math.max(fastest, Math.hypot(vx, vy), Math.abs(g.targetUp - g.up));
      if (!sliding) return;
      // In a leaning tray a gem held back by the wall or its neighbours must not keep gathering speed.
      if (Math.abs(vx) < Math.abs(g.vx)) g.vx = vx;
      if (slideY && Math.abs(vy) < Math.abs(g.vy)) g.vy = vy;
      if (Math.abs(vx) + Math.abs(vy) > 0.12) moving = true;
    });
    this.still = fastest > TREMBLE ? 0 : this.still + dt;
    return moving && this.still < 0.6;
  }

  /** Indexes of up to `count` neighbouring face-up gems in one groove, starting with the one nearest the pen. */
  under(x: number, y: number, count: number, reach = 1.3): LooseGem[] {
    const ready = this.gems.filter((g) => g.up > 0.9);
    const near = (g: LooseGem): number => Math.hypot(g.x - x, g.y - y);
    const first = ready.reduce<LooseGem | null>((a, b) => (!a || near(b) < near(a) ? b : a), null);
    if (!first || near(first) > reach) return [];
    return ready.filter((g) => Math.abs(g.y - first.y) < 0.5)
      .sort((a, b) => Math.abs(a.x - first.x) - Math.abs(b.x - first.x))
      .slice(0, count);
  }

  take(gems: readonly LooseGem[]): void {
    this.gems = this.gems.filter((g) => !gems.includes(g));
  }

  putBack(x: number, y: number): void {
    this.gems.push({ id: this.nextId++, x, y, vx: 0, vy: 0, turn: 0, up: 1, targetUp: 1 });
  }

  /** `rise` is how freely gems push each other up onto the ridges. */
  private separate(rise: number): void {
    for (let i = 0; i < this.gems.length; i++) {
      const a = this.gems[i]!;
      for (let j = 0; j < i; j++) {
        const b = this.gems[j]!;
        const dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d >= 0.98) continue;
        const push = (0.98 - d) / 2 / d;
        // Mostly along the groove, so a crowded groove spreads out before spilling over.
        a.x += (dx || 0.01) * push;
        b.x -= (dx || 0.01) * push;
        a.y += dy * push * rise;
        b.y -= dy * push * rise;
        const swap = 0.25 * (a.vx - b.vx);
        a.vx -= swap;
        b.vx += swap;
      }
    }
    for (const g of this.gems) {
      g.x = Math.max(0.5, Math.min(TRAY_WIDTH - 0.5, g.x));
      g.y = Math.max(0.5, Math.min(TRAY_HEIGHT - 0.5, g.y));
    }
  }
}
