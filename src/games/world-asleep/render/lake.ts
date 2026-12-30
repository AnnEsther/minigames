import { createRng } from '../../../shared/rng';
import type { Mix } from '../audio/layers';
import type { Mood } from '../core/hush';
import type { Company } from '../core/words';
import { AMBER, canvasOf, glow, grain, haze, line, MOON, paintSky, pine, ridge, round, smooth, soft, wash, type Ctx, type Point } from './paint';
import type { Scene, View } from './scene';

const TALL = 1000, SHORE = 470;
/** One easy breath: a little longer out than in. About six a minute, slowing slightly. */
const IN = 4.4, OUT = 5.8;

/** How full a breath is, from 0 to 1, `t` seconds into it. */
export function breathAt(t: number): number {
  const at = t % (IN + OUT);
  return at < IN ? smooth(at / IN) : 1 - smooth((at - IN) / OUT);
}

/** A small boat on a still lake. Nothing has to be done here. */
export class Lake implements Scene {
  private back!: HTMLCanvasElement;
  private front!: HTMLCanvasElement;
  private boat!: HTMLCanvasElement;
  private mist!: HTMLCanvasElement;
  private view: View = { width: 1, height: 1, ratio: 1 };
  private scale = 1;
  private wide = 1000;
  private time = 0;
  private breath = 0;
  private ripples: { x: number; y: number; age: number }[] = [];
  private readonly flies = Array.from({ length: 9 }, (_, i) => ({ x: createRng(i + 1)(), y: createRng(i + 40)(), at: createRng(i + 80)() * 9 }));

  constructor(private readonly company: Company) {}

  resize(view: View): void {
    this.view = view;
    this.scale = view.height / TALL;
    this.wide = view.width / this.scale;
    const scale = Math.min(1.5, this.scale * view.ratio), w = this.wide;
    this.back = canvasOf(w, TALL, scale, (c) => this.paint(c, w));
    this.front = canvasOf(w, 300, scale, (c) => paintReeds(c, w));
    this.boat = canvasOf(420, 260, scale, paintBoat);
    this.mist = canvasOf(700, 120, 0.4, (c) => {
      const random = createRng(3);
      for (let i = 0; i < 12; i++) {
        haze(c, 150 + random() * 400, 60 + (random() - 0.5) * 30, 90 + random() * 60, 14 + random() * 16, '150,154,186', 0.2);
      }
    });
  }

  tap(x: number, y: number): void {
    const at = { x: x / this.scale, y: y / this.scale, age: 0 };
    if (at.y > SHORE + 20 && this.ripples.length < 4) this.ripples.push(at);
  }

  mix = (mood: Mood): Mix => ({ rain: 0, wind: 0.25, water: 0.75, leaves: 0.3 * mood.sound, fire: 0 });

  draw(c: Ctx, dt: number, slow: number, mood: Mood): void {
    this.time += slow;
    // Breath keeps real time, slowing only a little, so that it stays comfortable to follow.
    this.breath += dt * (0.86 + 0.14 * mood.motion);
    const { ratio } = this.view, w = this.wide, s = this.scale * ratio;
    const moon = this.moon(w);
    c.setTransform(s, 0, 0, s, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(this.back, 0, 0, w, TALL);

    const full = this.company === 'breath' ? breathAt(this.breath) : 0.35 + 0.1 * Math.sin(this.time * 0.35);
    glow(c, moon, 190, 190 + full * 170, MOON, 0.16 + full * 0.3);
    glow(c, moon, SHORE + 230, 150 + full * 180, MOON, 0.05 + full * 0.16);

    // Moonlight on the water.
    c.fillStyle = `rgb(${MOON})`;
    for (let i = 0; i < 30; i++) {
      const y = SHORE + 14 + (i / 30) ** 1.4 * 500, spread = 12 + (y - SHORE) * 0.16;
      const sway = Math.sin(this.time * 0.6 + i * 1.9);
      c.globalAlpha = (0.05 + 0.13 * (0.5 + 0.5 * sway)) * (1 - i / 38) * (0.6 + full * 0.4);
      c.fill(round(moon + sway * spread * 0.35, y, spread * (0.6 + 0.4 * Math.cos(this.time * 0.4 + i)), 1.6 + i * 0.05));
    }
    c.globalAlpha = 1;

    for (const r of this.ripples) {
      r.age += dt;
      const t = r.age / 7;
      c.lineWidth = 2;
      for (const delay of [0, 0.13, 0.27]) {
        const own = Math.max(0, t - delay) / (1 - delay);
        c.strokeStyle = `rgba(${MOON},${0.3 * Math.sin(Math.min(1, own) * Math.PI) * (1 - own)})`;
        c.stroke(round(r.x, r.y, 6 + own * 150, 2 + own * 40));
      }
    }
    this.ripples = this.ripples.filter((r) => r.age < 7);

    const bx = w * 0.5 + Math.sin(this.time * 0.11) * 12, by = 700 + Math.sin(this.time * 0.55) * 4, tilt = Math.sin(this.time * 0.43) * 0.014;
    c.save();
    c.translate(bx, by + 26);
    c.scale(1, -0.5);
    c.rotate(tilt);
    c.globalAlpha = 0.24;
    c.drawImage(this.boat, -210, -210, 420, 260);
    c.restore();
    c.save();
    c.translate(bx, by);
    c.rotate(tilt);
    c.drawImage(this.boat, -210, -210, 420, 260);
    glow(c, 128, -62, 130 + 5 * Math.sin(this.time * 1.7), AMBER, 0.62 * Math.max(0, mood.light * 1.5 - 0.5));
    c.restore();

    c.globalAlpha = 0.5 + 0.4 * mood.light;
    for (let i = 0; i < 3; i++) {
      const span = w + 700, x = ((this.time * (3 + i * 1.6) + i * 420) % span) - 700;
      c.drawImage(this.mist, x, SHORE - 60 + i * 56, 700, 120);
    }
    c.globalAlpha = 1;
    this.flies.forEach((f, i) => {
      const here = Math.min(1, Math.max(0, mood.detail * 11 - i));
      const x = f.x * w + Math.sin(this.time * 0.3 + f.at) * 40, y = 560 + f.y * 330 + Math.cos(this.time * 0.23 + f.at * 2) * 26;
      glow(c, x, y, 13, AMBER, here * 0.75 * smooth(0.5 + 0.5 * Math.sin(this.time * 0.8 + f.at * 3)));
    });
    c.drawImage(this.front, 0, TALL - 300, w, 300);
  }

  private moon(w: number): number {
    return w * (w > 1100 ? 0.66 : 0.6);
  }

  private paint(c: Ctx, w: number): void {
    const random = createRng(12);
    const shore = (moon: Point | null): HTMLCanvasElement => canvasOf(w, SHORE, c.canvas.height / TALL, (l) => {
      const random = createRng(12);
      paintSky(l, w, SHORE, moon, createRng(2));
      ridge(l, w, 400, 130, SHORE, '#3d4163', random, 170);
      ridge(l, w, 440, 70, SHORE, '#2b304d', random, 110);
      for (let x = -10; x < w + 20; x += 13 + random() * 17) {
        const h = 22 + random() * 36;
        pine(l, x, SHORE + 3, h * 1.3, random() < 0.5 ? '#1b2036' : '#20263e', random);
      }
    });
    c.drawImage(shore([this.moon(w), 190]), 0, 0, w, SHORE);
    // The water repeats the sky, darker and stretched.
    c.save();
    c.translate(0, SHORE);
    c.scale(1, -(TALL - SHORE) / SHORE);
    c.drawImage(shore(null), 0, -SHORE, w, SHORE);
    c.restore();
    const deep = c.createLinearGradient(0, SHORE, 0, TALL);
    deep.addColorStop(0, 'rgba(24,28,54,.42)');
    deep.addColorStop(1, 'rgba(8,11,28,.88)');
    c.fillStyle = deep;
    c.fillRect(0, SHORE, w, TALL - SHORE);
    for (let i = 0; i < 90; i++) {
      const y = SHORE + random() ** 0.8 * (TALL - SHORE), x = random() * w, l = 20 + random() * 90;
      line(c, [[x, y], [x + l / 2, y + 2], [x + l, y]], 1.4, random() < 0.5 ? 'rgba(160,166,204,.07)' : 'rgba(4,6,18,.2)');
    }
    grain(c, w, TALL, random, 900);
  }
}

function paintBoat(c: Ctx): void {
  const random = createRng(4);
  c.translate(210, 210);
  const area = [-170, -60, 340, 90] as const;
  wash(c, soft([[-176, -48], [-100, -34], [0, -30], [110, -36], [178, -54], [150, -16], [0, -4], [-140, -12]]), '#1d1a2a', area, random);
  // A blanket and a pillow are already in it.
  wash(c, soft([[-120, -26], [-92, -58], [-30, -52], [40, -50], [74, -26], [0, -14]]), '#55506f', area, random);
  wash(c, soft([[-138, -30], [-128, -60], [-92, -64], [-78, -36], [-100, -24]]), '#8b8496', area, random);
  wash(c, soft([[-178, -50], [-120, -26], [0, -18], [120, -28], [180, -56], [150, 12], [80, 30], [-80, 30], [-148, 10]]), '#59432f', area, random, { pools: 16 });
  for (const y of [-4, 12]) line(c, [[-150, y - 14], [0, y + 4], [152, y - 16]], 2, 'rgba(14,12,22,.5)');
  line(c, [[128, -30], [128, -104], [128, -96]], 5, '#46362a');
  wash(c, soft([[116, -44], [114, -78], [128, -88], [142, -78], [140, -44]]), '#8a6238', [112, -90, 32, 50], random);
}

function paintReeds(c: Ctx, w: number): void {
  const random = createRng(9);
  for (const side of [0, 1]) {
    for (let i = 0; i < 26; i++) {
      const x = side ? w - random() ** 1.7 * w * 0.3 : random() ** 1.7 * w * 0.3, h = 70 + random() * 190, lean = (random() - 0.5) * 60;
      line(c, [[x, 310], [x + lean * 0.2, 310 - h * 0.6], [x + lean, 300 - h]], 3 + random() * 4, ['#141a2b', '#1b2532', '#202c31'][i % 3]!);
      if (i % 6 === 0) line(c, [[x + lean * 0.86, 300 - h * 0.98], [x + lean, 300 - h - 26]], 10, '#2a2430');
    }
  }
}
