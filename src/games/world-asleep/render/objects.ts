import { createRng, type Rng } from '../../../shared/rng';
import type { Painted } from '../core/things';
import { box, canvasOf, line, rough, round, soft, wash, type Ctx, type Point } from './paint';

const INK = 'rgba(20,18,30,.55)';
type Draw = (c: Ctx, r: Rng) => void;
/** Everything is painted within about 90 of the middle. */
const AREA = [-90, -90, 180, 180] as const;
const fill = (c: Ctx, path: Path2D, color: string, r: Rng): void => wash(c, path, color, AREA, r, { strength: 0.15, pools: 10 });
const mirror = (points: Point[]): Point[] => [...points, ...points.slice().reverse().map(([x, y]): Point => [-x, y])];

const DRAW: Record<Painted, Draw> = {
  pear(c, r) {
    fill(c, soft(mirror([[8, -62], [24, -40], [28, -10], [58, 22], [54, 66], [14, 80]])), '#8d9455', r);
    line(c, [[0, -58], [3, -74], [12, -86]], 5, '#5b432f');
    fill(c, soft([[8, -76], [30, -92], [56, -80], [34, -68]]), '#5d7350', r);
  },
  lemon(c, r) {
    c.rotate(-0.3);
    fill(c, soft([[-84, 0], [-62, -18], [-30, -48], [30, -48], [62, -18], [84, 0], [62, 18], [30, 48], [-30, 48], [-62, 18]]), '#b7a052', r);
  },
  leaf(c, r) {
    c.rotate(0.5);
    fill(c, soft([[0, -96], [34, -50], [46, 0], [28, 46], [0, 70], [-28, 46], [-46, 0], [-34, -50]]), '#6f7d4f', r);
    line(c, [[0, -76], [3, 0], [0, 92]], 3, INK);
    for (const y of [-38, -8, 22]) for (const s of [-1, 1]) line(c, [[1, y + 14], [s * 15, y + 3], [s * 29, y - 11]], 1.8, INK);
  },
  acorn(c, r) {
    fill(c, soft(mirror([[46, -20], [46, 24], [22, 62], [4, 84]])), '#8b6841', r);
    fill(c, soft(mirror([[20, -58], [58, -42], [60, -14], [20, -10]])), '#5e4a37', r);
    for (let i = -2; i < 3; i++) line(c, [[i * 20 - 6, -44], [i * 20 + 4, -30], [i * 20 - 4, -18]], 2, INK);
    line(c, [[0, -52], [2, -68], [10, -80]], 6, '#5e4a37');
  },
  mushroom(c, r) {
    fill(c, soft(mirror([[14, -10], [16, 30], [26, 76], [10, 82]])), '#b1a48e', r);
    fill(c, soft(mirror([[20, -76], [66, -44], [84, 2], [40, 12]])), '#8a5a55', r);
    for (const [x, y, s] of [[-34, -26, 9], [4, -48, 11], [36, -20, 8], [-6, -14, 6]] as const) fill(c, round(x, y, s, s * 0.8), '#b9ab95', r);
  },
  cloud(c, r) {
    fill(c, soft([[-88, 34], [-84, 0], [-52, -10], [-40, -46], [2, -56], [30, -26], [64, -24], [88, 8], [82, 36], [0, 42]]), '#8c90ab', r);
  },
  feather(c, r) {
    c.rotate(0.6);
    fill(c, soft([[0, -100], [24, -60], [28, -10], [16, 40], [0, 54], [-20, 34], [-26, -14], [-18, -62]]), '#7f86a0', r);
    line(c, [[0, -84], [3, 0], [-2, 96]], 3, '#c2b9a8');
    for (let y = -58; y < 40; y += 16) for (const s of [-1, 1]) line(c, [[1, y + 12], [s * 10, y + 4], [s * 20, y - 6]], 1.3, INK);
  },
  snail(c, r) {
    fill(c, soft([[-88, 58], [-40, 40], [30, 42], [58, 22], [60, -14], [80, -18], [88, 12], [70, 56], [0, 66]]), '#8f8270', r);
    fill(c, round(-8, 4, 48), '#7a5a4c', r);
    const spiral: Point[] = Array.from({ length: 26 }, (_, i) => [-8 + Math.cos(i * 0.62) * (42 - i * 1.6), 4 + Math.sin(i * 0.62) * (42 - i * 1.6)]);
    line(c, spiral, 3.5, INK);
    line(c, [[70, -14], [74, -36]], 3, '#8f8270');
    line(c, [[82, -10], [92, -30]], 3, '#8f8270');
  },
  seashell(c, r) {
    fill(c, soft([[-12, 74], [-60, 40], [-88, -10], [-60, -54], [0, -72], [60, -54], [88, -10], [60, 40], [12, 74]]), '#a88b86', r);
    for (let i = -3; i <= 3; i++) line(c, [[i * 2.5, 62], [i * 15, 0], [i * 21, -50 + Math.abs(i) * 7]], 2.2, INK);
  },
  teacup(c, r) {
    line(c, [[50, -22], [92, -22], [84, 22], [38, 28]], 9, '#8c93a8');
    fill(c, soft(mirror([[60, -44], [60, -20], [46, 34], [12, 46]])), '#8c93a8', r);
    fill(c, round(0, -38, 57, 11), '#5f4335', r);
    fill(c, round(0, 58, 80, 13), '#7b8299', r);
    line(c, [[-42, 0], [0, 12], [42, 0]], 3, '#5c6480');
  },
  spoon(c, r) {
    c.rotate(0.6);
    fill(c, soft([[-5, -20], [-8, 90], [8, 90], [5, -20]]), '#80705c', r);
    fill(c, round(0, -52, 29, 42), '#8f7d66', r);
    fill(c, round(1, -50, 19, 30), '#6d5c49', r);
  },
  jug(c, r) {
    line(c, [[34, -44], [92, -46], [84, 24], [42, 34]], 10, '#6d8089');
    fill(c, soft([[-36, -74], [-52, -60], [-26, -40], [-54, 6], [-46, 72], [0, 80], [46, 72], [54, 6], [26, -40], [34, -74], [0, -68]]), '#6d8089', r);
    line(c, [[-46, 14], [0, 26], [46, 14]], 4, '#4d5d68');
  },
  umbrella(c, r) {
    line(c, [[0, -60], [0, 40], [4, 84], [28, 82], [28, 64]], 6, '#6f543c');
    fill(c, soft([[-92, 4], [-78, -50], [0, -88], [78, -50], [92, 4], [62, -8], [32, 8], [0, -6], [-32, 8], [-62, -8]]), '#566c66', r);
    for (const x of [-32, 32]) line(c, [[0, -76], [x * 0.8, -44], [x, 0]], 2, INK);
  },
  mitten(c, r) {
    fill(c, soft([[-36, 44], [-42, -30], [-20, -82], [22, -80], [36, -36], [36, -6], [58, -34], [76, -18], [58, 20], [36, 48]]), '#87606a', r);
    fill(c, rough(box(-40, 40, 76, 34), r, 2), '#a08a80', r);
    for (let x = -30; x < 34; x += 10) line(c, [[x, 44], [x, 70]], 2, INK);
  },
  button(c, r) {
    fill(c, round(0, 0, 66), '#7d6a80', r);
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke(round(0, 0, 49));
    for (const [x, y] of [[-15, -15], [15, -15], [-15, 15], [15, 15]] as const) fill(c, round(x, y, 7), '#231f30', r);
  },
  hat(c, r) {
    fill(c, soft(mirror([[34, -56], [44, -20], [46, 24], [20, 30]])), '#5c5a4c', r);
    fill(c, round(0, 32, 90, 17), '#66634f', r);
    fill(c, soft([[-46, 6], [0, 16], [46, 6], [47, 24], [0, 34], [-47, 24]]), '#7b5148', r);
  },
  'ball of yarn'(c, r) {
    line(c, [[40, 48], [66, 78], [92, 62]], 4, '#6f7f94');
    fill(c, round(0, 4, 62), '#6f7f94', r);
    c.save();
    c.clip(round(0, 4, 60));
    for (let i = -4; i <= 4; i++) line(c, [[-70, i * 17 - 20], [0, i * 17 + 12], [70, i * 17 - 8]], 2, INK);
    for (let i = -1; i <= 2; i++) line(c, [[i * 18 - 40, -70], [i * 18 + 8, 0], [i * 18 - 20, 74]], 3, '#8b99aa');
    c.restore();
  },
  pencil(c, r) {
    c.rotate(0.8);
    fill(c, rough(box(-12, -72, 24, 120), r, 1), '#a5854c', r);
    fill(c, rough([[-12, 48], [12, 48], [0, 86]], r, 0.6), '#b8a283', r);
    fill(c, rough([[-4, 73], [4, 73], [0, 87]], r, 0.3), '#2b2836', r);
    fill(c, rough(box(-12, -90, 24, 20), r, 1), '#8a5f60', r);
  },
  basket(c, r) {
    line(c, [[-60, -6], [-56, -96], [56, -96], [60, -6]], 8, '#7a5f42');
    fill(c, soft(mirror([[78, -10], [66, 60], [30, 70]])), '#8b6d4b', r);
    for (let y = 8; y < 64; y += 15) line(c, [[-64, y], [0, y + 8], [64, y]], 2.2, INK);
    for (let x = -48; x <= 48; x += 19) line(c, [[x, -4], [x * 0.86, 62]], 2, INK);
    fill(c, round(0, -6, 74, 11), '#6f5539', r);
  },
  'wooden boat'(c, r) {
    line(c, [[2, 34], [2, -88]], 5, '#6b5138');
    fill(c, soft([[8, -84], [40, -40], [66, 14], [8, 16]]), '#a99c86', r);
    fill(c, soft([[-6, -66], [-12, -20], [-48, 14], [-6, 16]]), '#93887a', r);
    fill(c, soft([[-94, 28], [-70, 62], [-20, 74], [40, 72], [80, 56], [96, 26], [0, 36]]), '#74543c', r);
    line(c, [[-70, 48], [0, 58], [76, 46]], 2.5, INK);
  },
  wheel(c, r) {
    for (let i = 0; i < 4; i++) line(c, [[Math.cos(i * 0.785) * 66, Math.sin(i * 0.785) * 66], [-Math.cos(i * 0.785) * 66, -Math.sin(i * 0.785) * 66]], 8, '#6d5239');
    c.lineWidth = 15;
    c.strokeStyle = '#7d6045';
    c.stroke(round(0, 0, 70));
    c.lineWidth = 2;
    c.strokeStyle = INK;
    c.stroke(round(0, 0, 78));
    c.stroke(round(0, 0, 62));
    fill(c, round(0, 0, 17), '#8b6d4e', r);
  },
  key(c, r) {
    c.rotate(0.7);
    c.lineWidth = 12;
    c.strokeStyle = '#8f7a4e';
    c.stroke(round(0, -54, 26));
    fill(c, rough(box(-6, -28, 12, 114), r, 1), '#8f7a4e', r);
    fill(c, rough(box(4, 54, 26, 12), r, 1), '#8f7a4e', r);
    fill(c, rough(box(4, 74, 20, 11), r, 1), '#8f7a4e', r);
  },
  bell(c, r) {
    fill(c, round(0, 66, 14), '#5f4d35', r);
    fill(c, soft(mirror([[8, -76], [34, -56], [40, 0], [72, 50], [50, 62]])), '#94794a', r);
    line(c, [[-52, 38], [0, 48], [52, 38]], 3, INK);
    c.lineWidth = 6;
    c.strokeStyle = '#94794a';
    c.stroke(round(0, -78, 10));
  },
  envelope(c, r) {
    c.rotate(-0.1);
    fill(c, rough(box(-84, -52, 168, 108), r, 2), '#a39781', r);
    line(c, [[-82, -48], [-8, 14], [8, 14], [82, -48]], 3, INK);
    fill(c, round(0, 12, 15), '#7d4b49', r);
  },
  chair(c, r) {
    for (const [x, y, w, h] of [[-46, -90, 12, 176], [34, -90, 12, 176], [-46, 10, 92, 14], [-36, -76, 72, 13], [-36, -46, 72, 12], [-36, 48, 72, 8]] as const) fill(c, rough(box(x, y, w, h), r, 1.4), '#7a5d44', r);
    fill(c, soft([[-54, 8], [0, 0], [54, 8], [50, 24], [0, 28], [-50, 24]]), '#6a7863', r);
  },
  kite(c, r) {
    line(c, [[0, 50], [30, 70], [0, 86], [40, 98]], 3, '#a39781');
    fill(c, rough([[0, -92], [56, -26], [0, 52], [-56, -26]], r, 1.5), '#6c6c96', r);
    fill(c, rough([[0, -92], [56, -26], [0, -26]], r, 1), '#85748f', r);
    line(c, [[0, -90], [0, 50]], 3, INK);
    line(c, [[-54, -26], [54, -26]], 3, INK);
  },
  'spinning top'(c, r) {
    c.rotate(0.15);
    fill(c, rough(box(-6, -88, 12, 50), r, 1), '#8b6d4e', r);
    fill(c, soft(mirror([[24, -44], [80, -18], [54, 30], [8, 88]])), '#73586b', r);
    line(c, [[-66, -10], [0, 8], [66, -10]], 7, '#a08d66');
  },
  'paper star'(c, r) {
    const star: Point[] = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2, d = i % 2 ? 38 : 88;
      return [Math.cos(a) * d, Math.sin(a) * d];
    });
    fill(c, rough(star, r, 1.5), '#a3957a', r);
    for (let i = 0; i < 10; i += 2) line(c, [[0, 0], star[i]!], 1.8, INK);
  },
};

/** A painting of one thing, 240 units across with the thing in the middle. */
export const paintThing = (name: Painted, scale: number): HTMLCanvasElement => canvasOf(240, 240, scale, (c) => {
  c.translate(120, 120);
  DRAW[name](c, createRng(name.length * 31 + name.charCodeAt(0)));
});
