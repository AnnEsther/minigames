import { createRng } from '../../../shared/rng';
import { canvasOf, line, round, soft, wash, type Ctx, type Point } from './paint';

export type Kind = 'fox' | 'hedgehog' | 'rabbit' | 'badger' | 'bear';

interface Look { body: string; belly: string; size: number; eyes: readonly [Point, Point] }
const LOOKS: Record<Kind, Look> = {
  fox: { body: '#8a5a3c', belly: '#b09a84', size: 1, eyes: [[-58, -34], [-34, -32]] },
  hedgehog: { body: '#5d4c41', belly: '#8d7a66', size: 0.62, eyes: [[-60, -18], [-44, -18]] },
  rabbit: { body: '#7d7570', belly: '#a49a92', size: 0.68, eyes: [[-58, -40], [-38, -39]] },
  badger: { body: '#4b4a55', belly: '#a19a92', size: 0.95, eyes: [[-62, -30], [-38, -28]] },
  bear: { body: '#574539', belly: '#7c6655', size: 1.55, eyes: [[-60, -36], [-36, -34]] },
};
const AREA = [-110, -90, 220, 130] as const;

/** Lying curled up on the ground at the bottom middle of a picture 260 by 190. */
function paintBody(c: Ctx, kind: Kind): void {
  const { body, belly } = LOOKS[kind];
  const random = createRng(kind.length * 9);
  c.translate(130, 160);
  const fill = (path: Path2D, color: string): void => wash(c, path, color, AREA, random, { strength: 0.15, pools: 10 });
  if (kind === 'hedgehog') {
    fill(soft([[-84, 6], [-70, -30], [-30, -72], [40, -78], [92, -34], [94, 12], [0, 20]]), body);
    for (let i = 0; i < 70; i++) {
      const a = random() * Math.PI, d = 26 + random() * 48, x = 14 + Math.cos(a) * d * 1.1, y = -4 - Math.sin(a) * d;
      line(c, [[x, y], [x + Math.cos(a) * 13, y - Math.sin(a) * 13]], 2, i % 3 ? '#8d7a66' : '#322a2a');
    }
    fill(soft([[-94, 0], [-78, -22], [-46, -38], [-30, -10], [-44, 14], [-80, 12]]), belly);
    c.fillStyle = '#1b1720';
    c.fill(round(-88, -3, 5));
    return;
  }
  if (kind === 'fox') fill(soft([[20, 6], [70, -20], [112, -14], [106, 14], [40, 24], [-50, 22], [-60, 8]]), '#94694a');
  fill(soft([[-60, 14], [-64, -24], [-20, -64], [48, -70], [94, -34], [96, 12], [20, 22]]), body);
  const ears: Point[][] = kind === 'rabbit' ? [[[-66, -50], [-60, -92], [-44, -88], [-48, -48]], [[-42, -50], [-24, -88], [-10, -78], [-28, -46]]]
    : kind === 'fox' ? [[[-80, -44], [-78, -84], [-52, -56]], [[-42, -56], [-22, -80], [-16, -42]]]
      : [[[-80, -46], [-82, -66], [-62, -66], [-58, -52]], [[-36, -52], [-30, -68], [-12, -62], [-18, -42]]];
  for (const ear of ears) fill(soft(ear), body);
  fill(soft([[-92, -10], [-80, -48], [-46, -62], [-14, -46], [-8, -12], [-40, 14], [-76, 10]]), kind === 'badger' ? belly : body);
  if (kind === 'badger') for (const x of [-68, -36]) line(c, [[x + 4, -54], [x, -30], [x - 10, -8]], 11, '#3a3843');
  else fill(soft([[-90, -6], [-72, -22], [-46, -20], [-40, 4], [-66, 14]]), belly);
  c.fillStyle = '#1b1720';
  c.fill(round(-80, -10, 6, 4.5));
  if (kind === 'fox') fill(soft([[92, -16], [116, -12], [108, 12], [84, 8]]), belly);
}

function paintBlanket(c: Ctx, color: string): void {
  const random = createRng(color.charCodeAt(2));
  c.translate(130, 160);
  const shape = soft([[-34, 24], [-40, -26], [-8, -70], [50, -80], [104, -40], [112, 22], [40, 32]]);
  wash(c, shape, color, AREA, random, { strength: 0.2, pools: 14 });
  c.save();
  c.clip(shape);
  for (let i = -2; i < 7; i++) line(c, [[i * 26 - 40, 36], [i * 26 - 18, -30], [i * 26 + 26, -90]], 2, 'rgba(225,210,185,.2)');
  for (let i = 0; i < 5; i++) line(c, [[-50, 20 - i * 24], [30, 12 - i * 26], [120, 28 - i * 22]], 2, 'rgba(225,210,185,.2)');
  c.restore();
}

/** A small animal lying down, who falls asleep under a blanket. */
export class Creature {
  private readonly body: HTMLCanvasElement;
  private readonly blanket: HTMLCanvasElement;
  readonly size: number;

  constructor(private readonly kind: Kind, blanket: string, scale: number) {
    this.size = LOOKS[kind].size;
    this.body = canvasOf(260, 190, scale * this.size, (c) => paintBody(c, kind));
    this.blanket = canvasOf(260, 200, scale * this.size, (c) => paintBlanket(c, blanket));
  }

  /** `asleep` from 0 to 1. Awake, they blink now and then; asleep, they breathe more slowly. */
  draw(c: Ctx, x: number, y: number, asleep: number, time: number): void {
    const breath = 1 + 0.016 * Math.sin(time * (1.5 - asleep * 0.6) + x);
    c.save();
    c.translate(x, y);
    c.scale(this.size, this.size);
    c.save();
    c.scale(1, breath);
    c.drawImage(this.body, -130, -160, 260, 190);
    c.restore();
    const shut = Math.max(asleep * 2.5, Math.sin(time * 0.7 + x) > 0.985 ? 1 : 0);
    for (const [ex, ey] of LOOKS[this.kind].eyes) {
      if (shut >= 1) line(c, [[ex - 6, ey], [ex, ey + 4], [ex + 6, ey]], 2.4, '#1b1720');
      else {
        c.fillStyle = '#1b1720';
        c.fill(round(ex, ey, 4.6, 5.4 * (1 - shut)));
        c.fillStyle = 'rgba(230,205,160,.7)';
        if (shut < 0.5) c.fill(round(ex - 1.4, ey - 1.8, 1.4));
      }
    }
    if (asleep > 0) {
      const t = Math.min(1, asleep);
      c.globalAlpha = Math.min(1, t * 1.6);
      c.scale(1, breath);
      c.drawImage(this.blanket, -130 + (1 - t) * 34, -160 - (1 - t) * 40, 260, 200);
    }
    c.restore();
  }
}
