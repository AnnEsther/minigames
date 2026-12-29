import { createRng, type Rng } from '../../shared/rng';

/** A picture that comes with the game. It is painted by code, so it is sharp at any size and needs no files. */
export interface Scene {
  id: string;
  name: string;
  /** Paints on a surface of WIDE by TALL units. */
  paint(c: CanvasRenderingContext2D, random: Rng): void;
}

export const WIDE = 1200;
export const TALL = 900;

type C = CanvasRenderingContext2D;

const between = (random: Rng, a: number, b: number): number => a + random() * (b - a);
const pick = <T>(random: Rng, list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

function circle(c: C, x: number, y: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}

function oval(c: C, x: number, y: number, rx: number, ry: number, turn: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
}

function shape(c: C, fill: string, ...points: [number, number][]): void {
  c.fillStyle = fill;
  c.beginPath();
  points.forEach(([x, y]) => c.lineTo(x, y));
  c.closePath();
  c.fill();
}

function sky(c: C, ...stops: string[]): void {
  const g = c.createLinearGradient(0, 0, 0, TALL);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  c.fillStyle = g;
  c.fillRect(0, 0, WIDE, TALL);
}

function cloud(c: C, random: Rng, x: number, y: number, size: number, color = '#fffdf6'): void {
  for (let i = 0; i < 9; i++) oval(c, x + (i - 4) * size * 0.34, y - Math.sin((i / 8) * Math.PI) * size * 0.4 * between(random, 0.5, 1.1), size * 0.36, size * 0.27, 0, color);
}

/** Rolling ground from height `y` down. Returns its height at any x. */
function hill(c: C, y: number, swell: number, shift: number, top: string, bottom: string): (x: number) => number {
  const at = (x: number): number => y + Math.sin(x / 210 + shift) * swell + Math.sin(x / 83 + shift * 2) * swell * 0.3;
  const g = c.createLinearGradient(0, y - swell, 0, TALL);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, TALL);
  for (let x = 0; x <= WIDE; x += 8) c.lineTo(x, at(x));
  c.lineTo(WIDE, TALL);
  c.fill();
  return at;
}

function grass(c: C, random: Rng, count: number, y: (x: number) => number, colors: readonly string[], tall = 26): void {
  for (let i = 0; i < count; i++) {
    const x = random() * WIDE, top = y(x);
    const base = top + (TALL - top) * random() ** 1.3;
    const h = tall * (0.4 + (base / TALL) * random());
    c.strokeStyle = pick(random, colors);
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(x, base);
    c.quadraticCurveTo(x, base - h * 0.6, x + between(random, -9, 9), base - h);
    c.stroke();
  }
}

function flower(c: C, random: Rng, x: number, y: number, r: number, petal: string, middle: string, petals = 5 + Math.floor(random() * 8)): void {
  const turn = random() * 7;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < petals; i++) {
      const a = turn + layer * 0.3 + (i / petals) * Math.PI * 2;
      const reach = r * (layer ? 0.4 : 0.6);
      oval(c, x + Math.cos(a) * reach, y + Math.sin(a) * reach, r * (layer ? 0.32 : 0.45), r * Math.min(0.3, 2 / petals), a, petal);
      c.strokeStyle = '#0000001f';
      c.lineWidth = r * 0.03;
      c.stroke();
    }
  }
  circle(c, x, y, r * 0.26, middle);
  for (let i = 0; i < 7; i++) circle(c, x + between(random, -0.16, 0.16) * r, y + between(random, -0.16, 0.16) * r, r * 0.035, '#0000004d');
}

function leaf(c: C, x: number, y: number, size: number, turn: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(size * 0.5, -size * 0.42, size, 0);
  c.quadraticCurveTo(size * 0.5, size * 0.42, 0, 0);
  c.fill();
  c.strokeStyle = '#ffffff38';
  c.lineWidth = size * 0.04;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(size * 0.9, 0);
  c.stroke();
  c.restore();
}

function tree(c: C, random: Rng, x: number, y: number, size: number, greens: readonly string[], fruit?: string): void {
  shape(c, '#6d4a2c', [x - size * 0.09, y], [x - size * 0.05, y - size], [x + size * 0.05, y - size], [x + size * 0.1, y]);
  for (let i = 0; i < 60; i++) {
    const a = random() * 7, r = Math.sqrt(random()) * size * 0.55;
    circle(c, x + Math.cos(a) * r, y - size * 1.15 + Math.sin(a) * r * 0.85, size * between(random, 0.09, 0.17), pick(random, greens));
  }
  if (fruit) for (let i = 0; i < 16; i++) circle(c, x + between(random, -0.5, 0.5) * size, y - size * between(random, 0.8, 1.5), size * 0.045, fruit);
}

function pine(c: C, x: number, y: number, size: number, color: string, light: string): void {
  shape(c, '#3a2719', [x - size * 0.05, y], [x + size * 0.05, y], [x + size * 0.05, y - size * 0.3], [x - size * 0.05, y - size * 0.3]);
  for (let i = 0; i < 4; i++) {
    const base = y - size * (0.15 + i * 0.27), w = size * (0.4 - i * 0.075);
    shape(c, color, [x - w, base], [x, base - size * 0.45], [x + w, base]);
    shape(c, light, [x - w, base], [x, base - size * 0.45], [x - w * 0.35, base]);
  }
}

const LEAVES = ['#4d7a35', '#5f8f3f', '#3e682c', '#76a34c', '#89b257'] as const;
const PETALS = ['#e8505b', '#f59a3c', '#f9d057', '#f7f3ea', '#c35bb0', '#7c69cf', '#f28db2', '#4c8fd6', '#d7354f', '#ffb7a1'] as const;

export const scenes: Scene[] = [
  {
    id: 'cottage', name: 'Cottage Garden',
    paint(c, random) {
      sky(c, '#8cc7ea', '#cfe9f3', '#fdf0d2');
      circle(c, 1010, 130, 62, '#ffe9a3');
      for (const [x, y, s] of [[180, 130, 120], [480, 85, 90], [790, 175, 130]] as const) cloud(c, random, x, y, s);
      hill(c, 430, 46, 0.6, '#a9c98a', '#86ad66');
      const far = hill(c, 495, 34, 2.4, '#8db868', '#6d9a4c');
      for (let i = 0; i < 13; i++) { const x = 30 + i * 96 + random() * 40; if (x < 380 || x > 850) tree(c, random, x, far(x) + 22, between(random, 56, 100), LEAVES, i % 3 ? undefined : '#d8403a'); }
      const near = hill(c, 640, 16, 4, '#79ab4f', '#4a7a32');
      // Path
      shape(c, '#dcc79a', [596, 668], [650, 668], [820, 900], [470, 900]);
      for (let i = 0; i < 70; i++) { const y = between(random, 675, 895), w = 27 + (y - 668) * 0.62; oval(c, 625 + between(random, -1, 1) * w, y, between(random, 7, 17), 6, 0, pick(random, ['#c3a874', '#eadbb8', '#b1945f'])); }
      // Cottage
      shape(c, '#f6ead0', [430, 670], [430, 450], [810, 450], [810, 670]);
      for (let i = 0; i < 130; i++) { c.fillStyle = pick(random, ['#e4d2ac', '#fbf3df', '#d9c49a']); c.fillRect(between(random, 432, 780), between(random, 452, 658), 26, 11); }
      shape(c, '#9c5a45', [690, 400], [690, 235], [750, 235], [750, 400]);
      for (let y = 240; y < 390; y += 16) for (let x = 692; x < 748; x += 19) { c.fillStyle = pick(random, ['#b06a52', '#8d4d3a', '#c17c61']); c.fillRect(x + (y % 32 ? 0 : 6), y, 16, 12); }
      for (let i = 0; i < 8; i++) circle(c, 722 + Math.sin(i) * 26 + i * 13, 215 - i * 24, 15 + i * 4, `rgba(255,255,255,${0.62 - i * 0.06})`);
      shape(c, '#b98a46', [380, 478], [500, 292], [740, 292], [860, 478]);
      for (let i = 0; i < 900; i++) { const y = between(random, 296, 474), k = (y - 292) / 186; const x = between(random, 503 - k * 118, 737 + k * 118); c.strokeStyle = pick(random, ['#d9ad62', '#9a6f33', '#c99a50', '#86602b']); c.lineWidth = 2.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (x - 620) * 0.04, Math.min(484, y + 20)); c.stroke(); }
      for (const x of [478, 700]) {
        c.fillStyle = '#7a5233'; c.fillRect(x - 6, 518, 84, 78);
        c.fillStyle = '#ffe7a0'; c.fillRect(x, 524, 72, 66);
        c.fillStyle = '#7a5233'; c.fillRect(x + 33, 524, 6, 66); c.fillRect(x, 554, 72, 6);
        c.fillStyle = '#4f8a8b'; c.fillRect(x - 28, 518, 22, 78); c.fillRect(x + 78, 518, 22, 78);
        for (let i = 0; i < 14; i++) flower(c, random, x + between(random, -8, 82), 604 + random() * 14, 12, pick(random, PETALS), '#f7d154', 6);
      }
      c.fillStyle = '#8b3f35'; c.beginPath(); c.roundRect(588, 530, 74, 140, [37, 37, 0, 0]); c.fill();
      c.strokeStyle = '#6b2d26'; c.lineWidth = 3; for (const x of [606, 625, 644]) { c.beginPath(); c.moveTo(x, 540); c.lineTo(x, 668); c.stroke(); }
      circle(c, 650, 604, 5, '#f3c95b');
      for (let i = 0; i < 170; i++) { const a = i / 170 * Math.PI, x = 625 + Math.cos(a) * between(random, 46, 66), y = 566 - Math.sin(a) * between(random, 46, 70) + (i % 5) * 4; leaf(c, x, y, 17, random() * 7, pick(random, LEAVES)); if (i % 6 === 0) flower(c, random, x, y, 11, '#f28db2', '#fbe08a', 6); }
      // Fence and flowers
      for (let x = 6; x < WIDE; x += 34) { if (x > 480 && x < 780) continue; const y = 748; shape(c, '#fdf8ea', [x, y], [x + 9, y - 14], [x + 18, y], [x + 18, y + 72], [x, y + 72]); c.fillStyle = '#dcd2b8'; c.fillRect(x + 14, y, 4, 72); }
      c.fillStyle = '#f3ecd6'; for (const [x, w] of [[0, 486], [780, 420]] as const) { c.fillRect(x, 765, w, 9); c.fillRect(x, 798, w, 9); }
      grass(c, random, 1500, (x) => near(x) + 30, LEAVES);
      for (let i = 0; i < 190; i++) { const x = random() * WIDE, y = between(random, 700, 890); if (Math.abs(x - 638) < 40 + (y - 668) * 0.75) continue; flower(c, random, x, y, 9 + (y - 690) * 0.1, pick(random, PETALS), '#f7d154'); }
    },
  },
  {
    id: 'balloons', name: 'Balloon Morning',
    paint(c, random) {
      sky(c, '#4d8fd1', '#9fd0ee', '#ffe3bd', '#f9b795');
      for (let i = 0; i < 9; i++) cloud(c, random, random() * WIDE, between(random, 70, 420), between(random, 60, 140), pick(random, ['#fffaf0', '#ffeede', '#f7e3e3']));
      for (const [y, s, color, snow] of [[430, 1, '#7d86b5', '#f5f3fa'], [500, 2.7, '#5f7199', '#dfe5f2']] as const) {
        for (let i = 0; i < 9; i++) {
          const x = i * 150 + Math.sin(i * 3 + s) * 60, h = 130 + Math.abs(Math.sin(i * 2.1 + s)) * 130;
          shape(c, color, [x - 150, y + 90], [x, y - h * 0.8], [x + 150, y + 90]);
          shape(c, '#00000020', [x + 150, y + 90], [x, y - h * 0.8], [x + 26, y + 90]);
          shape(c, snow, [x - 38, y - h * 0.8 + 50], [x, y - h * 0.8], [x + 38, y - h * 0.8 + 50], [x + 16, y - h * 0.8 + 38], [x, y - h * 0.8 + 62], [x - 18, y - h * 0.8 + 38]);
        }
      }
      const shore = hill(c, 590, 12, 1, '#7ca15b', '#56803f');
      for (let i = 0; i < 46; i++) { const x = random() * WIDE; pine(c, x, shore(x) + between(random, 2, 34), between(random, 45, 100), pick(random, ['#2f5d43', '#3a6c4a', '#28523f']), '#4f8a5f'); }
      const water = c.createLinearGradient(0, 640, 0, TALL);
      ['#f6c9a4', '#86b9d6', '#33689d'].forEach((s, i) => water.addColorStop(i / 2, s));
      c.fillStyle = water; c.fillRect(0, 646, WIDE, 260);
      for (let i = 0; i < 520; i++) { const y = between(random, 650, 898); c.strokeStyle = pick(random, ['#ffffff66', '#ffd9b088', '#2b5c9055', '#7fb7d877']); c.lineWidth = 1 + (y - 640) * 0.014; c.beginPath(); const x = random() * WIDE; c.moveTo(x, y); c.quadraticCurveTo(x + 20, y - 4, x + between(random, 24, 90), y); c.stroke(); }
      const sets = [['#e34b4b', '#fbe9c6'], ['#f3a52f', '#7c3f98'], ['#2f9c95', '#f7f1dd'], ['#3f66c4', '#f7c948'], ['#d94f8c', '#ffd7e2'], ['#6fae45', '#fdf3b3'], ['#8a56c2', '#f2a7c3'], ['#ee6c36', '#2f6f8f']] as const;
      const spots = [[230, 260, 118], [560, 190, 92], [880, 270, 132], [1090, 130, 66], [90, 90, 58], [400, 430, 70], [710, 440, 60], [1120, 430, 74]] as const;
      spots.forEach(([x, y, r], i) => {
        const [a, b] = sets[i]!;
        const body = (): void => { c.beginPath(); c.moveTo(x - r * 0.26, y + r * 1.25); c.bezierCurveTo(x - r * 0.5, y + r * 0.8, x - r, y + r * 0.5, x - r, y); c.arc(x, y, r, Math.PI, 0); c.bezierCurveTo(x + r, y + r * 0.5, x + r * 0.5, y + r * 0.8, x + r * 0.26, y + r * 1.25); c.closePath(); };
        c.save(); body(); c.clip();
        c.fillStyle = a; c.fillRect(x - r, y - r, r * 2, r * 2.4);
        for (let k = -2; k <= 2; k++) { c.fillStyle = b; c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x + k * r * 0.62, y, x + k * r * 0.17, y + r * 1.3); c.lineTo(x + (k + 0.5) * r * 0.17, y + r * 1.3); c.quadraticCurveTo(x + (k + 0.5) * r * 0.62, y, x, y - r); c.fill(); }
        c.fillStyle = a; c.fillRect(x - r, y + r * 0.02, r * 2, r * 0.24);
        for (let k = -5; k <= 5; k++) i % 2 ? circle(c, x + k * r * 0.19, y + r * 0.14, r * 0.07, b) : shape(c, b, [x + k * r * 0.2, y + r * 0.04], [x + (k + 0.5) * r * 0.2, y + r * 0.14], [x + k * r * 0.2, y + r * 0.24], [x + (k - 0.5) * r * 0.2, y + r * 0.14]);
        const shine = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r * 1.2);
        shine.addColorStop(0, '#ffffff70'); shine.addColorStop(0.5, '#ffffff00'); shine.addColorStop(1, '#00002e59');
        c.fillStyle = shine; c.fillRect(x - r, y - r, r * 2, r * 2.4);
        c.restore();
        c.strokeStyle = '#5a4030'; c.lineWidth = r * 0.02; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(x + k * r * 0.24, y + r * 1.25); c.lineTo(x + k * r * 0.15, y + r * 1.55); c.stroke(); }
        c.fillStyle = '#8f5f35'; c.beginPath(); c.roundRect(x - r * 0.17, y + r * 1.53, r * 0.34, r * 0.25, r * 0.05); c.fill();
        c.fillStyle = '#c08a52'; c.fillRect(x - r * 0.19, y + r * 1.52, r * 0.38, r * 0.05);
      });
      for (let i = 0; i < 12; i++) { const x = random() * WIDE, y = between(random, 60, 400); c.strokeStyle = '#33405a'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x - 11, y - 5); c.quadraticCurveTo(x - 5, y - 9, x, y); c.quadraticCurveTo(x + 5, y - 9, x + 11, y - 5); c.stroke(); }
    },
  },
  {
    id: 'mushrooms', name: 'Mushroom Wood',
    paint(c, random) {
      sky(c, '#24462f', '#4e7d47', '#a9bf6c');
      for (let i = 0; i < 26; i++) { const x = random() * WIDE, w = between(random, 14, 54); c.fillStyle = pick(random, ['#2c3a26', '#3d4a2c', '#4b5434']); c.fillRect(x, 0, w, 640); c.fillStyle = '#ffffff12'; c.fillRect(x, 0, w * 0.3, 640); }
      for (let i = 0; i < 8; i++) shape(c, '#fff6bd17', [100 + i * 150, 0], [170 + i * 150, 0], [60 + i * 150, 700], [-90 + i * 150, 700]);
      for (let i = 0; i < 420; i++) leaf(c, random() * WIDE, random() ** 2 * 300 - 20, between(random, 24, 54), random() * 7, pick(random, ['#3f7135', '#57893f', '#7ba84d', '#2f5a2f', '#a1bf5a']));
      const ground = hill(c, 610, 20, 1.2, '#55752f', '#2c4420');
      for (let i = 0; i < 900; i++) { const x = random() * WIDE; circle(c, x, ground(x) + random() ** 1.4 * 290, between(random, 4, 15), pick(random, ['#5d8236', '#47692b', '#799b44', '#3b5826'])); }
      const mushroom = (x: number, y: number, s: number, cap: string, dark: string): void => {
        const stem = c.createLinearGradient(x - s * 0.2, 0, x + s * 0.2, 0);
        stem.addColorStop(0, '#fff8e6'); stem.addColorStop(1, '#cdb994');
        c.fillStyle = stem; c.beginPath(); c.moveTo(x - s * 0.13, y - s); c.quadraticCurveTo(x - s * 0.13, y - s * 0.3, x - s * 0.24, y); c.quadraticCurveTo(x, y + s * 0.1, x + s * 0.24, y); c.quadraticCurveTo(x + s * 0.13, y - s * 0.3, x + s * 0.13, y - s); c.fill();
        oval(c, x, y - s * 0.95, s * 0.6, s * 0.14, 0, '#ecdcb9');
        c.strokeStyle = '#b89f7488'; c.lineWidth = s * 0.012; for (let k = -12; k <= 12; k++) { c.beginPath(); c.moveTo(x + k * s * 0.012, y - s * 0.97); c.lineTo(x + k * s * 0.046, y - s * 0.95 + s * 0.13 * Math.sqrt(1 - (k / 13) ** 2)); c.stroke(); }
        const top = c.createRadialGradient(x - s * 0.2, y - s * 1.4, s * 0.05, x, y - s * 1.1, s * 0.75);
        top.addColorStop(0, cap); top.addColorStop(1, dark);
        c.save(); c.beginPath(); c.moveTo(x - s * 0.66, y - s * 0.93); c.bezierCurveTo(x - s * 0.6, y - s * 1.75, x + s * 0.6, y - s * 1.75, x + s * 0.66, y - s * 0.93); c.quadraticCurveTo(x, y - s * 1.12, x - s * 0.66, y - s * 0.93); c.fillStyle = top; c.fill(); c.clip();
        for (let i = 0; i < 17; i++) oval(c, x + between(random, -0.55, 0.55) * s, y - s * between(random, 1, 1.52), s * between(random, 0.03, 0.085), s * between(random, 0.025, 0.06), 0, '#fff7e8');
        c.restore();
      };
      for (const [x, y, s, a, b] of [[240, 720, 270, '#f0553f', '#a51f22'], [860, 735, 330, '#ea4a3a', '#981a20'], [560, 700, 170, '#f3a54a', '#b85f1d'], [1090, 745, 150, '#c983cf', '#74418a'], [430, 800, 120, '#ef6a4b', '#a82a24'], [690, 840, 110, '#f5c05a', '#bb7424'], [90, 820, 130, '#8fb6e0', '#47699f'], [1010, 870, 110, '#f0553f', '#a51f22']] as const) mushroom(x, y, s, a, b);
      for (let i = 0; i < 34; i++) { const x = random() * WIDE, y = between(random, 760, 905), way = random() < 0.5 ? -1 : 1; for (let k = 0; k < 13; k++) { const px = x + way * k * 6.5, py = y - k * 12 + k * k * 0.55, l = 34 - k * 2.2; leaf(c, px, py, l, -0.5, '#6fa548'); leaf(c, px, py, l, Math.PI + 0.1, '#58913d'); } }
      for (let i = 0; i < 60; i++) flower(c, random, random() * WIDE, between(random, 770, 890), between(random, 8, 15), pick(random, ['#fdf8ea', '#cfa3e6', '#f9d057', '#9cc6f0']), '#f7d154', 5);
      for (const [x, y] of [[215, 345], [905, 330], [560, 470], [330, 850]] as const) { oval(c, x, y, 17, 13, 0, '#d92b2b'); circle(c, x + 15, y, 7, '#222'); c.fillStyle = '#222'; c.fillRect(x - 15, y - 1, 30, 2); for (const [a, b] of [[-7, -6], [3, -7], [-7, 6], [3, 7]] as const) circle(c, x + a, y + b, 2.8, '#222'); }
      for (let i = 0; i < 60; i++) { const x = random() * WIDE, y = random() * 640; circle(c, x, y, 9, '#fff8b022'); circle(c, x, y, 3, '#fff8b0d0'); }
    },
  },
  {
    id: 'quilt', name: 'Patchwork Quilt',
    paint(c, random) {
      const size = 150;
      const sets = [['#c8443f', '#f6dcc4', '#7d1f2b'], ['#3e6fa8', '#dfeaf2', '#f0b44c'], ['#5f8f3f', '#f7f0d5', '#2f5a2f'], ['#e58a3a', '#fff3d9', '#8a4423'], ['#8a5fa8', '#f0e1f3', '#e87ea1'], ['#2f8f8a', '#e2f3ee', '#d9503f'], ['#e2a7b4', '#fff7f5', '#a33f5c'], ['#d9b13f', '#fdf7dc', '#54708f']] as const;
      let last = -1;
      for (let row = 0; row < 6; row++) for (let col = 0; col < 8; col++) {
        const x = col * size, y = row * size, m = size / 2;
        let set = Math.floor(random() * sets.length);
        if (set === last) set = (set + 3) % sets.length;
        last = set;
        const [a, b, d] = sets[set]!;
        c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, size, size); c.clip();
        c.fillStyle = b; c.fillRect(0, 0, size, size);
        const kind = (row * 3 + col * 5 + Math.floor(random() * 2)) % 8;
        if (kind === 0) for (let k = 0; k < 4; k++) { c.save(); c.translate(m, m); c.rotate((k * Math.PI) / 2); shape(c, a, [0, 0], [m, -m], [0, -m]); shape(c, d, [0, 0], [m, -m], [m, 0]); c.restore(); }
        else if (kind === 1) { for (let i = 0; i < 25; i++) circle(c, (i % 5) * 32 + 11, Math.floor(i / 5) * 32 + 11, 10, i % 2 ? a : d); }
        else if (kind === 2) for (let i = 0; i < 8; i++) { c.fillStyle = i % 4 === 1 ? d : i % 2 ? b : a; c.fillRect(i * 19, 0, 19, size); }
        else if (kind === 3) flower(c, random, m, m, 68, a, d, 8);
        else if (kind === 4) for (let i = 5; i > 0; i--) { c.fillStyle = [a, b, d][i % 3]!; c.fillRect(m - i * 15, m - i * 15, i * 30, i * 30); }
        else if (kind === 5) { shape(c, a, [m, 8], [m + 18, m - 18], [size - 8, m], [m + 18, m + 18], [m, size - 8], [m - 18, m + 18], [8, m], [m - 18, m - 18]); shape(c, d, [m, m - 28], [m + 28, m], [m, m + 28], [m - 28, m]); }
        else if (kind === 6) for (let i = 0; i < 36; i++) { c.fillStyle = (i + Math.floor(i / 6)) % 2 ? a : i % 5 ? b : d; c.fillRect((i % 6) * 25, Math.floor(i / 6) * 25, 25, 25); }
        else { c.fillStyle = a; c.beginPath(); c.moveTo(m, size - 22); c.bezierCurveTo(-28, m, 24, 4, m, 48); c.bezierCurveTo(size - 24, 4, size + 28, m, m, size - 22); c.fill(); for (let i = 0; i < 9; i++) circle(c, m + between(random, -34, 34), m + between(random, -22, 22), 4.5, b); }
        // Printed cloth and a seam
        for (let i = 0; i < 40; i++) circle(c, random() * size, random() * size, 1.3, '#ffffff66');
        c.strokeStyle = '#00000047'; c.lineWidth = 3; c.strokeRect(0, 0, size, size);
        c.strokeStyle = '#fffbeccc'; c.lineWidth = 2; c.setLineDash([9, 6]); c.strokeRect(8, 8, size - 16, size - 16); c.setLineDash([]);
        c.restore();
      }
    },
  },
  {
    id: 'flowers', name: 'Flower Market',
    paint(c, random) {
      c.fillStyle = '#2f4a28'; c.fillRect(0, 0, WIDE, TALL);
      for (let i = 0; i < 900; i++) leaf(c, random() * WIDE, random() * TALL, between(random, 30, 78), random() * 7, pick(random, [...LEAVES, '#2f5a2f', '#9fbf6a']));
      const placed: [number, number, number][] = [];
      for (let i = 0; i < 4200 && placed.length < 330; i++) {
        const r = i < 500 ? between(random, 58, 96) : i < 1600 ? between(random, 30, 50) : between(random, 13, 24);
        const x = random() * WIDE, y = random() * TALL;
        if (placed.some(([a, b, s]) => Math.hypot(a - x, b - y) < (s + r) * 0.8)) continue;
        placed.push([x, y, r]);
        circle(c, x + r * 0.08, y + r * 0.12, r * 0.95, '#1a2c1666');
        const color = pick(random, PETALS);
        if (random() < 0.3) {
          // A rose: petals curling inwards
          for (let k = 9; k > 0; k--) { circle(c, x + Math.cos(k * 2.4) * r * 0.1, y + Math.sin(k * 2.4) * r * 0.1, (r * k) / 9.5, color); c.strokeStyle = '#0000003d'; c.lineWidth = r * 0.035; c.stroke(); c.strokeStyle = '#ffffff52'; c.beginPath(); c.arc(x + Math.cos(k * 2.4) * r * 0.1, y + Math.sin(k * 2.4) * r * 0.1, (r * k) / 10, k, k + 2); c.stroke(); }
        } else flower(c, random, x, y, r, color, pick(random, ['#f7d154', '#5a3420', '#fff3c4', '#a3482b']));
      }
      for (const [x, y, a] of [[300, 240, '#f59a3c'], [840, 610, '#4c8fd6'], [1040, 200, '#f9d057']] as const) {
        for (const k of [-1, 1]) { oval(c, x + k * 32, y - 17, 34, 25, k * 0.5, '#2a1d18'); oval(c, x + k * 31, y - 17, 27, 19, k * 0.5, a); oval(c, x + k * 23, y + 21, 23, 19, -k * 0.6, '#2a1d18'); oval(c, x + k * 23, y + 20, 17, 13, -k * 0.6, a); circle(c, x + k * 42, y - 23, 5, '#fff'); }
        oval(c, x, y, 5, 30, 0, '#2a1d18');
      }
    },
  },
  {
    id: 'camp', name: 'Starlit Camp',
    paint(c, random) {
      sky(c, '#0c1440', '#2a2f74', '#7a4f94', '#e08a7c');
      for (let i = 0; i < 700; i++) { const along = random(), x = along * WIDE, y = 330 - along * 260 + (random() + random() - 1) * 170; circle(c, x, y, between(random, 5, 26), pick(random, ['#b9a6f00a', '#ffd9e80a', '#8fc2ff0c'])); }
      for (let i = 0; i < 480; i++) circle(c, random() * WIDE, random() ** 1.3 * 560, between(random, 0.7, 2.8), pick(random, ['#fff', '#ffe9b8', '#bcd6ff']));
      circle(c, 930, 160, 100, '#fff4cf1f'); circle(c, 930, 160, 66, '#fff4cf'); for (const [x, y, r] of [[910, 140, 13], [952, 176, 17], [936, 122, 8], [900, 182, 9]] as const) circle(c, x, y, r, '#e8d6a0');
      c.strokeStyle = '#ffffffb0'; c.lineWidth = 3; c.beginPath(); c.moveTo(270, 90); c.lineTo(420, 160); c.stroke(); circle(c, 420, 160, 5, '#fff');
      for (const [y, s, color] of [[520, 0.4, '#4a3f7a'], [580, 2.2, '#33305f']] as const) for (let i = 0; i < 9; i++) { const x = i * 155 + Math.sin(i * 5 + s) * 60; shape(c, color, [x - 170, y + 110], [x, y - 90 - Math.abs(Math.sin(i * 1.7 + s)) * 130], [x + 170, y + 110]); }
      const back = hill(c, 650, 14, 2, '#2c4a45', '#1c302e');
      for (let i = 0; i < 40; i++) { const x = random() * WIDE; if (x > 380 && x < 830 && i % 3) continue; pine(c, x, back(x) + between(random, 0, 36), between(random, 120, 250), pick(random, ['#17332f', '#1d3f38', '#122926']), '#2d5a4c'); }
      const front = hill(c, 730, 12, 3.3, '#35573a', '#1a2e20');
      const glow = c.createRadialGradient(610, 800, 10, 610, 800, 360);
      glow.addColorStop(0, '#ffb14e99'); glow.addColorStop(1, '#ffb14e00'); c.fillStyle = glow; c.fillRect(200, 440, 820, 460);
      // Tent
      shape(c, '#d9713a', [180, 800], [330, 560], [500, 790]); shape(c, '#f2a052', [330, 560], [430, 575], [580, 760], [500, 790]); shape(c, '#ffe29a', [280, 800], [330, 610], [390, 798]);
      for (let k = 0; k < 5; k++) shape(c, '#fbe3b4', [330 + k * 34, 562 + k * 44], [345 + k * 34, 578 + k * 44], [342 + k * 34, 600 + k * 44 - 10]);
      shape(c, '#a84f2a', [280, 800], [330, 610], [312, 800]);
      // Lanterns on a line
      c.strokeStyle = '#141d2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(330, 556); c.quadraticCurveTo(700, 660, 1100, 470); c.stroke();
      for (let k = 1; k < 9; k++) { const t = k / 9, x = (1 - t) ** 2 * 330 + 2 * t * (1 - t) * 700 + t * t * 1100, y = (1 - t) ** 2 * 556 + 2 * t * (1 - t) * 660 + t * t * 470; circle(c, x, y + 24, 36, '#ffdf8a2b'); oval(c, x, y + 24, 15, 19, 0, pick(random, ['#f9c74f', '#f28482', '#90dbf4', '#b8e08a', '#f7a8d0'])); c.fillStyle = '#4a3326'; c.fillRect(x - 7, y + 3, 14, 5); }
      // Fire
      for (let k = 0; k < 5; k++) { c.save(); c.translate(660, 838); c.rotate(k * 0.63 - 1.25); c.fillStyle = k % 2 ? '#6d4527' : '#8a5a33'; c.fillRect(-58, -8, 116, 16); circle(c, 58, 0, 8, '#d3a56d'); c.restore(); }
      for (const [w, h, color] of [[46, 130, '#e8472b'], [34, 98, '#f78b2c'], [21, 66, '#ffd355'], [9, 34, '#fff6d0']] as const) { c.fillStyle = color; c.beginPath(); c.moveTo(660 - w, 826); c.bezierCurveTo(660 - w * 1.4, 826 - h * 0.6, 660 - w * 0.2, 826 - h * 0.6, 660, 826 - h); c.bezierCurveTo(660 + w * 0.3, 826 - h * 0.55, 660 + w * 1.4, 826 - h * 0.6, 660 + w, 826); c.fill(); }
      for (let i = 0; i < 70; i++) circle(c, 660 + between(random, -70, 70), between(random, 520, 760), between(random, 1, 3.4), pick(random, ['#ffd355', '#f78b2c']));
      for (let k = 0; k < 15; k++) { const a = (k / 15) * Math.PI * 2; oval(c, 660 + Math.cos(a) * 88, 850 + Math.sin(a) * 25, 17, 12, 0, pick(random, ['#7a7f8c', '#9da1ab', '#5d6270'])); }
      // Log and guitar
      c.fillStyle = '#6a4629'; c.beginPath(); c.roundRect(850, 800, 260, 50, 25); c.fill(); oval(c, 1092, 825, 17, 25, 0, '#d8ae78'); oval(c, 1092, 825, 9, 14, 0, '#b58750');
      c.save(); c.translate(930, 775); c.rotate(-0.35); oval(c, 0, 20, 36, 32, 0, '#c9782f'); oval(c, 0, -24, 27, 24, 0, '#c9782f'); circle(c, 0, -6, 11, '#3d2413'); c.fillStyle = '#4e2f1a'; c.fillRect(-5, -140, 10, 120); c.fillRect(-10, -164, 20, 28); c.restore();
      grass(c, random, 1300, (x) => front(x) + 40, ['#3f6a42', '#2b4b31', '#54804c', '#223c28'], 30);
      for (let i = 0; i < 46; i++) { const x = random() * WIDE, y = between(random, 600, 880); circle(c, x, y, 9, '#e9ff9a26'); circle(c, x, y, 2.8, '#f0ffb0'); }
    },
  },
];

/** Paints a scene on a new canvas, `width` pixels wide. */
export function paintScene(scene: Scene, width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((width * TALL) / WIDE);
  const c = canvas.getContext('2d')!;
  c.scale(width / WIDE, width / WIDE);
  scene.paint(c, createRng(11));
  return canvas;
}
