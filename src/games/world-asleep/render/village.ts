import { createRng, type Rng } from '../../../shared/rng';
import type { Mix } from '../audio/layers';
import type { Mood } from '../core/hush';
import { Creature, type Kind } from './creatures';
import { AMBER, box, canvasOf, clump, glow, grain, haze, line, MOSS_LIGHT, paintSky, pine, ridge, rough, round, smooth, soft, wash, type Ctx, type Point } from './paint';
import type { Scene, View } from './scene';

/** The village in its own units, wider than most screens so there is somewhere to wander. */
const WIDE = 2600, TALL = 1000;
const ground = (x: number): number => 776 + 15 * Math.sin(x / 260) + 6 * Math.sin(x / 97);
/** Things further away move less when wandering. */
const FAR = 0.35;

type Thing = { x: number; y: number; reach: number; /** 0 awake, 1 settled. */ rest: number; settling: boolean } & (
  | { kind: 'lantern' | 'mushroom' | 'fire' }
  | { kind: 'window'; w: number; h: number }
  | { kind: 'gate' }
  | { kind: 'creature'; who: Kind; blanket: string }
);
/** Seconds to settle. */
const TAKES = { lantern: 3, mushroom: 4, fire: 6, window: 3.5, gate: 4, creature: 4 };
const SAID = {
  lantern: 'A lantern goes out.', mushroom: 'A mushroom dims.', fire: 'The fire burns down.', window: 'The curtains close.', gate: 'The gate swings shut.', creature: 'Someone small is tucked in.',
};

interface Cottage { x: number; w: number; h: number; roof: number; door: number; windows: Point[]; wall: string; thatch: string }
const COTTAGES: Cottage[] = [
  { x: 130, w: 330, h: 190, roof: 170, door: 0.72, windows: [[0.2, 0.42], [0.46, 0.42]], wall: '#5a5560', thatch: '#46513d' },
  { x: 830, w: 290, h: 215, roof: 190, door: 0.24, windows: [[0.55, 0.38], [0.82, 0.38]], wall: '#544f52', thatch: '#504a3f' },
  { x: 1560, w: 370, h: 180, roof: 200, door: 0.5, windows: [[0.18, 0.42], [0.82, 0.42]], wall: '#5c5458', thatch: '#3f4f45' },
  { x: 2270, w: 220, h: 170, roof: 210, door: 0.3, windows: [[0.7, 0.4]], wall: '#57525e', thatch: '#6a4a48' },
];
const PANE = 52;
const LANTERNS: Point[] = [[520, 560], [752, 590], [1190, 520], [1290, 575], [1475, 580], [2010, 590], [2205, 560]];
const FIRE = 660;

const settle = (thing: Omit<Thing, 'rest' | 'settling'>): Thing => ({ ...thing, rest: 0, settling: false }) as Thing;
const allThings = (): Thing[] => [
  ...COTTAGES.flatMap(({ x, w, h, windows }) => windows.map(([a, b]) => settle({ kind: 'window', x: x + a * w, y: ground(x + w / 2) - h + b * h, reach: 52, w: PANE, h: PANE * 1.15 } as Thing))),
  ...LANTERNS.map(([x, y]) => settle({ kind: 'lantern', x, y, reach: 54 } as Thing)),
  ...[575, 590, 1240, 1262, 1985, 2160].map((x) => settle({ kind: 'mushroom', x, y: ground(x) - 14, reach: 44 } as Thing)),
  settle({ kind: 'fire', x: FIRE, y: ground(FIRE) + 34, reach: 62 } as Thing),
  ...[1390, 2090].map((x) => settle({ kind: 'gate', x, y: ground(x) - 30, reach: 62 } as Thing)),
  ...([['fox', 350, 74, '#4d5a78'], ['hedgehog', 780, 96, '#6d5a4c'], ['rabbit', 1080, 80, '#5e5478'], ['badger', 1660, 86, '#4c6358'], ['bear', 2120, 120, '#6a5060']] as const)
    .map(([who, x, down, blanket]) => settle({ kind: 'creature', x, y: ground(x) + down, reach: who === 'bear' ? 105 : 70, who, blanket } as Thing)),
];

/** A woodland village at dusk. Whatever is touched goes to rest, and in time the rest follows by itself. */
export class Village implements Scene {
  private readonly things = allThings();
  private creatures = new Map<Thing, Creature>();
  private sky!: HTMLCanvasElement;
  private far!: HTMLCanvasElement;
  private land!: HTMLCanvasElement;
  private lamp!: HTMLCanvasElement;
  private view: View = { width: 1, height: 1, ratio: 1 };
  private scale = 1;
  private seen = 500;
  private camera = 250;
  private push = 0;
  private sinceDrag = 0;
  private time = 0;
  private untilNext = 20;
  private readonly flies = Array.from({ length: 16 }, (_, i) => ({ x: createRng(i + 21)() * WIDE, y: 640 + createRng(i + 60)() * 220, at: createRng(i + 9)() * 9 }));

  /** `soothed`: called whenever something settles because of a touch. */
  constructor(private readonly soothed: () => void) {}

  resize(view: View): void {
    this.view = view;
    this.scale = Math.max(view.height / TALL, view.width / WIDE);
    this.seen = view.width / this.scale;
    const scale = Math.min(1.35, this.scale * view.ratio);
    this.sky = canvasOf(this.seen, TALL, scale * 0.7, (c) => paintSky(c, this.seen, 760, [this.seen * 0.72, 150], createRng(2)));
    const farWide = this.seen + (WIDE - this.seen) * FAR;
    this.far = canvasOf(farWide, TALL, scale * 0.7, (c) => paintFar(c, farWide));
    this.land = canvasOf(WIDE, TALL, scale, paintLand);
    this.lamp = canvasOf(60, 90, scale * 1.2, paintLamp);
    this.creatures = new Map(this.things.flatMap((t) => (t.kind === 'creature' ? [[t, new Creature(t.who, t.blanket, scale)] as const] : [])));
    this.look(0);
  }

  private look(dx: number): void {
    this.camera = Math.max(0, Math.min(WIDE - this.seen, this.camera + dx));
  }

  drag(dx: number): void {
    this.look(-dx / this.scale);
    this.push = (-dx / this.scale) * 0.6 + this.push * 0.4;
    this.sinceDrag = 0;
  }

  tap(x: number, y: number): void {
    const at = { x: x / this.scale + this.camera, y: y / this.scale };
    // Fingers are at least this big, however small the village is drawn.
    const least = 26 / this.scale;
    let best: Thing | null = null, near = Infinity;
    for (const t of this.things) {
      const d = Math.hypot(t.x - at.x, t.y - (t.kind === 'creature' ? 30 : 0) - at.y) / Math.max(t.reach, least);
      if (!t.settling && d < 1 && d < near) [best, near] = [t, d];
    }
    if (best) this.settle(best);
  }

  next(): string {
    const free = this.things.filter((t) => !t.settling);
    const middle = this.camera + this.seen / 2;
    const thing = free.sort((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle))[0];
    if (!thing) return 'Everything here is resting.';
    this.settle(thing);
    return SAID[thing.kind];
  }

  private settle(thing: Thing): void {
    thing.settling = true;
    this.soothed();
  }

  /** Share of the lights still burning. */
  private get awake(): number {
    const lights = this.things.filter((t) => t.kind !== 'creature' && t.kind !== 'gate');
    return lights.reduce((sum, t) => sum + 1 - smooth(t.rest), 0) / lights.length;
  }

  mix = (mood: Mood): Mix => {
    const fire = this.things.find((t) => t.kind === 'fire')!;
    return { rain: 0, wind: 0.35 + 0.15 * mood.sound, water: 0.15, leaves: 0.5 * mood.sound * (0.4 + 0.6 * this.awake), fire: fire.settling ? 0 : 0.7 };
  };

  draw(c: Ctx, dt: number, slow: number, mood: Mood): void {
    this.time += slow;
    this.wander(dt, slow);
    // Left alone, the village puts itself to bed, a little faster as the evening goes on.
    this.untilNext -= dt * (mood.stage === 'exploring' ? 0.5 : mood.stage === 'repeating' ? 1 : 2);
    if (this.untilNext < 0) {
      this.untilNext = 22;
      const free = this.things.filter((t) => !t.settling);
      if (free.length) free[Math.floor((this.time * 7.3) % free.length)]!.settling = true;
    }
    for (const t of this.things) if (t.settling && t.rest < 1) t.rest = Math.min(1, t.rest + dt / TAKES[t.kind]);

    const { ratio } = this.view, s = this.scale * ratio, x0 = this.camera;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(this.sky, 0, 0, this.seen, TALL);
    c.setTransform(s, 0, 0, s, -x0 * FAR * s, 0);
    c.drawImage(this.far, 0, 0, this.seen + (WIDE - this.seen) * FAR, TALL);
    c.setTransform(s, 0, 0, s, -x0 * s, 0);
    c.drawImage(this.land, 0, 0, WIDE, TALL);

    const visible = (t: Thing): boolean => t.x > x0 - 260 && t.x < x0 + this.seen + 260;
    const things = this.things.filter(visible);
    for (const t of things) if (t.kind === 'gate') drawGate(c, t.x, ground(t.x) + 6, smooth(t.rest));
    for (const t of things) if (t.kind === 'creature') this.creatures.get(t)!.draw(c, t.x, t.y, smooth(t.rest), this.time);

    // Dusk deepens as the lights go out.
    const awake = this.awake;
    c.fillStyle = `rgba(8,10,26,${0.1 + 0.42 * (1 - awake)})`;
    c.fillRect(x0 - 5, 0, this.seen + 10, TALL);

    for (const t of things) this.drawLight(c, t);
    this.drawSmoke(c, awake);
    this.flies.forEach((f, i) => {
      const here = Math.min(1, Math.max(0, mood.detail * 18 - i));
      const x = f.x + Math.sin(this.time * 0.35 + f.at) * 50, y = f.y + Math.cos(this.time * 0.27 + f.at * 2) * 30;
      if (here && x > x0 && x < x0 + this.seen) glow(c, x, y, 12, AMBER, here * 0.7 * smooth(0.5 + 0.5 * Math.sin(this.time * 0.9 + f.at * 3)));
    });
    for (let i = 0; i < 4; i++) {
      const x = x0 + (((this.time * (4 + i) + i * 330) % (this.seen + 800)) - 400);
      haze(c, x, 800 + i * 34, 380, 34, '140,142,176', 0.1);
    }
  }

  private wander(dt: number, slow: number): void {
    this.sinceDrag += dt;
    if (this.sinceDrag > 0.05 && Math.abs(this.push) > 0.05) {
      this.look(this.push);
      this.push *= Math.exp(-4 * dt);
    }
    // After a while the view drifts along on its own, too slowly to follow.
    if (this.sinceDrag > 25) this.look(slow * 5 * Math.cos(this.time * 0.012));
  }

  private drawLight(c: Ctx, t: Thing): void {
    const lit = 1 - smooth(t.rest);
    const flicker = 1 + 0.05 * Math.sin(this.time * 2.1 + t.x) + 0.03 * Math.sin(this.time * 4.7 + t.x * 2);
    if (t.kind === 'lantern') {
      const sway = Math.sin(this.time * 0.7 + t.x) * 0.05;
      c.save();
      c.translate(t.x, t.y - 34);
      c.rotate(sway);
      c.drawImage(this.lamp, -30, -8, 60, 90);
      glow(c, 0, 38, 26, AMBER, lit * 1.1);
      glow(c, 0, 38, 150 * flicker, AMBER, lit * 0.62);
      c.restore();
      haze(c, t.x, ground(t.x) + 24, 120, 24, AMBER, 0.14 * lit);
    } else if (t.kind === 'mushroom') {
      c.globalAlpha = 0.35 + 0.65 * lit;
      for (const [dx, h] of [[-10, 18], [8, 27], [22, 13]] as const) {
        line(c, [[t.x + dx, t.y + 14], [t.x + dx + 1, t.y + 14 - h]], 4, '#77877f');
        c.fillStyle = '#5f9a8c';
        c.fill(soft([[t.x + dx - 12, t.y + 16 - h], [t.x + dx - 7, t.y + 2 - h], [t.x + dx + 7, t.y + 2 - h], [t.x + dx + 12, t.y + 16 - h]]));
      }
      c.globalAlpha = 1;
      glow(c, t.x + 5, t.y - 4, 62, MOSS_LIGHT, lit * (0.42 + 0.08 * Math.sin(this.time * 0.8 + t.x)));
    } else if (t.kind === 'fire') {
      for (let i = 0; i < 5; i++) {
        const h = (24 + 15 * Math.sin(this.time * 2.3 + i * 2)) * lit;
        if (h < 1) break;
        c.fillStyle = i % 2 ? 'rgba(214,142,70,.62)' : 'rgba(178,88,48,.62)';
        const x = t.x - 20 + i * 10;
        c.fill(soft([[x - 9, t.y - 6], [x - 5, t.y - 8 - h * 0.6], [x + 2, t.y - 12 - h], [x + 7, t.y - 8 - h * 0.5], [x + 9, t.y - 6]]));
      }
      glow(c, t.x, t.y - 16, 190 * flicker, AMBER, 0.12 * (1 - lit) * (1 - smooth(t.rest * 2 - 1)) + 0.66 * lit);
      glow(c, t.x, t.y - 8, 42, '190,84,52', 0.4 * (1 - 0.6 * smooth(t.rest)));
    } else if (t.kind === 'window') {
      const { w, h } = t, left = t.x - w / 2, top = t.y - h / 2;
      c.save();
      c.beginPath();
      c.rect(left, top, w, h);
      c.clip();
      c.fillStyle = `rgba(218,152,82,${0.86 * (0.12 + 0.88 * lit)})`;
      c.fillRect(left, top, w, h);
      const drawn = smooth(t.rest * 1.4) * (w / 2);
      for (const side of [0, 1]) {
        const cw = 7 + drawn * 0.9;
        c.fillStyle = lit > 0.5 ? '#7d4f46' : '#4d3a42';
        c.fillRect(side ? left + w - cw : left, top, cw, h);
        for (let f = 5; f < cw; f += 7) line(c, [[side ? left + w - f : left + f, top], [side ? left + w - f : left + f, top + h]], 1.2, 'rgba(15,12,24,.3)');
      }
      c.restore();
      line(c, [[t.x, top], [t.x, top + h]], 3.5, '#2e2629');
      line(c, [[left, t.y - 4], [left + w, t.y - 4]], 3.5, '#2e2629');
      glow(c, t.x, t.y, 120 * flicker, AMBER, 0.42 * lit);
    }
  }

  private drawSmoke(c: Ctx, awake: number): void {
    COTTAGES.forEach(({ x, w, h, roof }, n) => {
      const cx = x + w * 0.78, cy = ground(x + w / 2) - h - roof * 0.86;
      if (cx < this.camera - 200 || cx > this.camera + this.seen + 200) return;
      for (let i = 0; i < 5; i++) {
        const t = (this.time * 0.05 + i / 5 + n * 0.13) % 1;
        haze(c, cx + Math.sin(t * 5 + n) * 24 + t * 50, cy - t * 190, 18 + t * 46, 14 + t * 32, '150,146,170', 0.17 * Math.sin(t * Math.PI) * (0.25 + 0.75 * awake));
      }
    });
  }
}

function drawGate(c: Ctx, x: number, y: number, shut: number): void {
  const open = 1 - shut * 0.62;
  // The gate turns on its left post: seen edge-on when open, full width when shut.
  const w = 88 * (1 - open * 0.72);
  for (const h of [18, 46]) line(c, [[x - 44, y - h], [x - 44 + w, y - h + open * 9]], 5, '#5f4d3d');
  for (let i = 0; i < 5; i++) {
    const at = x - 40 + (i / 4) * (w - 8);
    line(c, [[at, y - 2 + (i / 4) * open * 9], [at, y - 62 + (i / 4) * open * 9 - (i % 2) * 5]], 6, i % 2 ? '#6b5745' : '#5a493b');
  }
}

function paintLamp(c: Ctx): void {
  const random = createRng(3);
  c.translate(30, 8);
  line(c, [[0, -8], [0, 12]], 2.5, '#2c2426');
  wash(c, soft([[-14, 24], [-8, 12], [8, 12], [14, 24]]), '#3c3233', [-14, 10, 28, 14], random);
  wash(c, rough(box(-12, 22, 24, 34), random, 0.8), '#5a4636', [-12, 22, 24, 34], random);
  wash(c, rough(box(-14, 54, 28, 7), random, 0.8), '#3c3233', [-14, 54, 28, 7], random);
}

function paintFar(c: Ctx, w: number): void {
  const random = createRng(17);
  ridge(c, w, 610, 190, 900, '#4a4a6c', random, 190);
  haze(c, w * 0.3, 640, w * 0.4, 60, '150,140,176', 0.22);
  ridge(c, w, 680, 120, 920, '#33385a', random, 140);
  haze(c, w * 0.7, 700, w * 0.4, 50, '140,136,172', 0.2);
  for (const [base, color, tall] of [[770, '#262e48', 150], [810, '#1c2438', 190]] as const) {
    for (let x = -20; x < w + 40; x += 24 + random() * 38) pine(c, x, base, tall * (0.6 + random() * 0.6), color, random);
    ridge(c, w, base - 8, 14, 1000, color, random, 90);
  }
}

function paintLand(c: Ctx): void {
  const random = createRng(31);
  const hill: Point[] = [[-60, 1080], [-60, ground(0)]];
  for (let x = 0; x <= WIDE + 60; x += 60) hill.push([x, ground(x)]);
  hill.push([WIDE + 80, 1080]);
  wash(c, soft(hill), '#2f3b33', [0, 760, WIDE, 260], random, { pools: 60, strength: 0.13 });
  bigTree(c, 1240, random);
  bigTree(c, 2140, random);
  for (const cottage of COTTAGES) paintCottage(c, cottage, random);
  // The path, paler where many feet have been.
  const path: Point[] = [];
  for (let x = -40; x <= WIDE + 80; x += 80) path.push([x, ground(x) + 62 + 12 * Math.sin(x / 120)]);
  for (let x = WIDE + 80; x >= -40; x -= 80) path.push([x, ground(x) + 112 + 14 * Math.sin(x / 150)]);
  wash(c, soft(path), '#54503f', [0, 820, WIDE, 80], random, { pools: 50, edge: 0.14, strength: 0.12 });
  for (let i = 0; i < 120; i++) {
    const x = random() * WIDE;
    wash(c, round(x, ground(x) + 74 + random() * 28, 8 + random() * 13, 4 + random() * 4), i % 2 ? '#625e55' : '#4a483f', [x - 20, 820, 40, 80], random, { pools: 2, edge: 0.2 });
  }
  for (const x of [1390, 2090]) fence(c, x, random);
  for (const [x, y] of LANTERNS) post(c, x, y, random);
  // Stones around the fire, and a log.
  const fy = ground(FIRE) + 34;
  wash(c, round(FIRE, fy, 50, 15), '#1b1a22', [FIRE - 50, fy - 15, 100, 30], random);
  for (const [dx, turn] of [[-14, 0.35], [14, -0.35]] as const) {
    c.save();
    c.translate(FIRE + dx, fy - 7);
    c.rotate(turn);
    wash(c, rough(box(-27, -6, 54, 12), random, 1), '#4b392d', [-27, -6, 54, 12], random);
    c.restore();
  }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, x = FIRE + Math.cos(a) * 54, y = fy + Math.sin(a) * 16;
    wash(c, soft([[x - 13, y + 5], [x - 8, y - 10], [x + 9, y - 9], [x + 13, y + 5], [x, y + 9]]), '#5b5a60', [x - 13, y - 10, 26, 20], random, { pools: 3 });
  }
  // Bushes, ferns and tufts of grass.
  for (let i = 0; i < 30; i++) {
    const x = random() * WIDE, y = ground(x) + 4, s = 20 + random() * 38;
    if (COTTAGES.some((h) => x > h.x - 20 && x < h.x + h.w + 20) || [1390, 2090].some((g) => Math.abs(x - g) < 90)) continue;
    for (let k = 0; k < 6; k++) {
      const px = x + (random() - 0.5) * s * 1.5, py = y - s * 0.25 - random() * s * 0.45, r = s * (0.36 + random() * 0.22);
      wash(c, clump(px, py, r, r * 0.8, random), ['#2c3a33', '#364534', '#3d4c39'][(i + k) % 3]!, [px - r, py - r, r * 2, r * 2], random, { pools: 3, edge: 0.14 });
    }
  }
  const blade = (x: number, y: number, h: number, width: number, color: string): void => line(c, [[x, y], [x + (random() - 0.5) * h * 0.3, y - h * 0.6], [x + (random() - 0.5) * h * 0.8, y - h]], width, color);
  for (let i = 0; i < 520; i++) {
    const x = random() * WIDE;
    blade(x, ground(x) + 8 + random() * 44, 8 + random() * 12, 1.8, ['#45553f', '#3a4a3b', '#4c5841'][i % 3]!);
  }
  // Tall grass in front, in tufts.
  for (let i = 0; i < 130; i++) {
    const x = (i / 130) * WIDE + random() * 26, tall = 26 + random() * 62;
    for (let k = 0; k < 13; k++) blade(x + (random() - 0.5) * 46, 1012, (tall + 14) * (0.55 + random() * 0.6), 2.4 + random() * 1.6, ['#141d20', '#19241f', '#1e2a24'][k % 3]!);
  }
  grain(c, WIDE, TALL, random, 2600);
}

function paintCottage(c: Ctx, { x, w, h, roof, door, windows, wall, thatch }: Cottage, random: Rng): void {
  const base = ground(x + w / 2) + 10, top = base - h - 10;
  // Chimney first, so that the roof overlaps it.
  wash(c, rough(box(x + w * 0.72, top - roof * 0.86, 42, roof * 0.7), random, 2), '#4b464f', [x + w * 0.72, top - roof, 42, roof], random);
  wash(c, rough(box(x + w * 0.72 - 6, top - roof * 0.88, 54, 12), random, 1.5), '#3e3a44', [x + w * 0.72, top - roof, 54, 14], random);
  wash(c, rough([[x + 5, top], [x + w - 4, top + 3], [x + w + 3, base], [x - 4, base + 3]], random, 2), wall, [x, top, w, h], random, { pools: 16, strength: 0.17 });
  for (const at of [0.03, 0.35, 0.66, 0.97]) line(c, [[x + w * at, top + 6], [x + w * at + 2, base - 4]], 8, '#3a2f2e');
  line(c, [[x + 6, base - h * 0.17], [x + w / 2, base - h * 0.17 + 2], [x + w - 6, base - h * 0.17]], 7, '#3a2f2e');
  for (let i = 0; i < 16; i++) {
    const sx = x + (i / 15) * w;
    wash(c, soft([[sx - 13, base + 4], [sx - 10, base - 12], [sx + 10, base - 12], [sx + 13, base + 4]]), '#4d4c54', [sx - 13, base - 12, 26, 16], random, { pools: 2 });
  }
  const dx = x + door * w - 28;
  wash(c, soft([[dx - 6, base + 14], [dx - 6, base - 90], [dx + 14, base - 122], [dx + 42, base - 122], [dx + 62, base - 90], [dx + 62, base + 14]]), '#38302f', [dx - 6, base - 120, 68, 124], random);
  wash(c, soft([[dx + 1, base + 12], [dx + 1, base - 84], [dx + 18, base - 112], [dx + 38, base - 112], [dx + 55, base - 84], [dx + 55, base + 12]]), '#4a5148', [dx, base - 112, 56, 116], random);
  for (const px of [14, 28, 42]) line(c, [[dx + px, base - 92], [dx + px, base - 4]], 1.6, 'rgba(12,12,20,.4)');
  c.fillStyle = '#9b8450';
  c.fill(round(dx + 46, base - 48, 3.5));
  for (const [a, b] of windows) {
    const wx = x + a * w, wy = ground(x + w / 2) - h + b * h;
    wash(c, rough(box(wx - PANE / 2 - 6, wy - PANE * 0.575 - 6, PANE + 12, PANE * 1.15 + 12), random, 1.4), '#33292a', [wx - 32, wy - 36, 64, 72], random);
    wash(c, soft([[wx - 38, wy + 34], [wx + 38, wy + 34], [wx + 34, wy + 50], [wx - 34, wy + 50]]), '#4c3b30', [wx - 38, wy + 34, 76, 16], random);
    for (let i = 0; i < 9; i++) {
      const lx = wx - 30 + i * 7.5;
      wash(c, round(lx, wy + 34 - random() * 9, 6, 7), i % 3 ? '#42553f' : '#6d5a78', [lx - 6, wy + 22, 12, 16], random, { pools: 1, edge: 0.16 });
    }
  }
  // A thick, sagging roof with moss on it.
  const eave = top + 22;
  wash(c, soft([[x - 48, eave + 14], [x - 40, eave - 14], [x + w * 0.14, top - roof * 0.6], [x + w * 0.24, top - roof], [x + w * 0.5, top - roof * 0.95], [x + w * 0.76, top - roof], [x + w * 0.86, top - roof * 0.6], [x + w + 40, eave - 14], [x + w + 48, eave + 14], [x + w * 0.75, eave + 4], [x + w * 0.5, eave + 12], [x + w * 0.25, eave + 4]]),
    thatch, [x - 40, top - roof, w + 80, roof + 30], random, { pools: 24, strength: 0.18 });
  for (let row = 0; row < 6; row++) {
    const t = row / 6, y = top - roof * 0.84 + t * (roof + 6), half = w * (0.27 + 0.27 * t);
    for (let i = 0; i < 17; i++) {
      const sx = x + w / 2 + (i / 16 - 0.5) * 2 * half;
      line(c, [[sx, y], [sx + (random() - 0.5) * 5 + (i / 16 - 0.5) * 8, y + 19]], 1.7, random() < 0.5 ? 'rgba(12,14,22,.28)' : 'rgba(190,182,140,.13)');
    }
  }
  for (let i = 0; i < 13; i++) {
    const t = random(), sx = x + w / 2 + (random() - 0.5) * w * (0.5 + 0.5 * t), y = top - roof * 0.8 + t * roof * 0.9, s = 9 + random() * 21;
    wash(c, clump(sx, y, s, s * 0.5, random), i % 2 ? '#4f6044' : '#46594a', [sx - s, y - s, s * 2, s * 2], random, { pools: 3, edge: 0.12 });
  }
}

function bigTree(c: Ctx, x: number, random: Rng): void {
  const y = ground(x) + 14;
  wash(c, soft([[x - 74, y + 6], [x - 38, y - 40], [x - 32, y - 230], [x - 66, y - 360], [x - 10, y - 330], [x + 40, y - 370], [x + 30, y - 230], [x + 38, y - 40], [x + 78, y + 6]]), '#37302f', [x - 70, y - 360, 140, 370], random, { pools: 16 });
  for (let i = 0; i < 6; i++) line(c, [[x - 24 + i * 9, y - 10], [x - 20 + i * 8, y - 150], [x - 22 + i * 10, y - 290]], 2, 'rgba(10,10,18,.4)');
  line(c, [[x - 20, y - 270], [x - 50, y - 300], [x - 60, y - 282]], 12, '#37302f');
  line(c, [[x + 16, y - 240], [x + 46, y - 262], [x + 62, y - 240]], 11, '#37302f');
  // Dark leaves behind, then smaller and lighter ones towards the moon.
  for (let i = 0; i < 95; i++) {
    const t = i / 95, a = random() * Math.PI * 2, d = Math.sqrt(random()) * (1 - t * 0.12);
    const px = x + Math.cos(a) * d * 225 + t * 14, py = y - 425 + Math.sin(a) * d * 118 - t * 22, s = 62 - t * 34 + random() * 16;
    wash(c, clump(px, py, s, s * 0.78, random), ['#222e30', '#28372f', '#304035', '#3a4a3b'][Math.min(3, Math.floor(t * 4 + random() * 0.8))]!, [px - s, py - s, s * 2, s * 2], random, { pools: 3, edge: 0.1 });
  }
  for (let i = 0; i < 260; i++) {
    const a = random() * Math.PI * 2, d = Math.sqrt(random()), px = x + Math.cos(a) * d * 240, py = y - 432 + Math.sin(a) * d * 128;
    c.fillStyle = ['rgba(98,118,86,.35)', 'rgba(20,28,32,.4)', 'rgba(76,96,80,.4)'][i % 3]!;
    c.fill(round(px, py, 6 + random() * 4, 3, a));
  }
}

function fence(c: Ctx, x: number, random: Rng): void {
  const y = ground(x) + 6;
  for (const side of [-1, 1]) {
    for (const h of [20, 46]) line(c, [[x + side * 48, y - h], [x + side * 110, y - h + 4], [x + side * 176, y - h - 1]], 5, '#4f4136');
    for (let i = 0; i < 6; i++) {
      const px = x + side * (62 + i * 22);
      wash(c, rough([[px - 5, y + 2], [px - 5, y - 56], [px, y - 66], [px + 5, y - 56], [px + 5, y + 2]], random, 1), '#5a4a3d', [px - 5, y - 66, 10, 68], random, { pools: 2 });
    }
    wash(c, rough(box(x + side * 48 - 7, y - 84, 14, 90), random, 1.4), '#443730', [x + side * 48 - 7, y - 84, 14, 90], random);
  }
}

function post(c: Ctx, x: number, y: number, random: Rng): void {
  // Two lanterns hang from the branches of the old tree instead.
  if (Math.abs(x - 1240) < 60) return line(c, [[x, y - 44], [x + 1, y - 160]], 2, '#2c2426');
  const foot = ground(x) + 12, px = x - 30;
  wash(c, rough([[px - 6, foot], [px - 4, y - 60], [px + 4, y - 60], [px + 7, foot]], random, 1.2), '#3d3230', [px - 6, y - 60, 13, foot - y + 60], random, { pools: 5 });
  line(c, [[px, y - 48], [px + 14, y - 58], [x, y - 44]], 5, '#3d3230');
}
