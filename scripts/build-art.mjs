// Draws the leaf and dandelion artwork behind the menus, and the app icons: node scripts/build-art.mjs
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

let seed = 11;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => a + random() * (b - a);
const n = (v) => Number(v.toFixed(1));
const greens = ['#7f9f58', '#6b8c48', '#94b06a', '#5d7d3e'];
const pick = (list) => list[Math.floor(random() * list.length)];

/** A seed head: fine white hairs, each ending in a small tuft. */
function puff(x, y, r) {
  let hairs = '', tufts = '';
  const count = Math.round(r * 0.9);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const d = r * (0.45 + 0.55 * Math.sqrt((i + 0.5) / count));
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    hairs += `M${n(x)} ${n(y)}L${n(px)} ${n(py)}`;
    for (const turn of [-0.8, 0, 0.8]) tufts += `M${n(px)} ${n(py)}l${n(Math.cos(a + turn) * r * 0.16)} ${n(Math.sin(a + turn) * r * 0.16)}`;
  }
  return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#fff" opacity=".22"/><path d="${hairs}" stroke="#fff" stroke-width=".8" opacity=".6"/>`
    + `<path d="${tufts}" stroke="#fff" stroke-width="1.3"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.13)}" fill="#b59a68"/>`;
}

/** A jagged dandelion leaf growing up from the ground. */
function dandelionLeaf(x, base, length, lean, color) {
  const left = [], right = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const w = Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)) * length * (i % 2 ? 0.17 : 0.07);
    const cx = x + lean * t * t, cy = base - length * t;
    left.push(`${n(cx - w)} ${n(cy + (i % 2 ? length * 0.04 : 0))}`);
    right.unshift(`${n(cx + w)} ${n(cy + (i % 2 ? length * 0.04 : 0))}`);
  }
  return `<path d="M${left.join('L')}L${right.join('L')}Z" fill="${color}"/>`
    + `<path d="M${n(x)} ${base}Q${n(x)} ${n(base - length / 2)} ${n(x + lean)} ${n(base - length)}" stroke="#d3e0b0" stroke-width="1.5" opacity=".5"/>`;
}

const W = 1100, H = 300;
let back = '', front = '';
for (let i = 0; i < 13; i++) {
  const x = 60 + i * 82 + between(-20, 20), r = between(18, 38);
  const top = between(r + 10, 170), lean = between(-14, 14);
  back += `<path d="M${n(x)} ${H}Q${n(x)} ${n((H + top) / 2)} ${n(x + lean)} ${n(top)}" stroke="#a9bf7c" stroke-width="3"/>` + puff(x + lean, top, r);
}
for (let x = 40; x < W - 30; x += 30) front += dandelionLeaf(x + between(-9, 9), H, between(45, 105), between(-30, 30), pick(greens));
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="none" stroke-linecap="round">${body}</svg>\n`;
writeFileSync('src/shell/art/dandelions.svg', svg(W, H, back + front));

/** A leafy branch hanging in from the top left corner. */
let branch = '<path d="M-5 30Q120 25 200 80T330 130M-5 60Q50 110 60 180T95 290" stroke="#6b4a2b" stroke-width="5"/>';
const leaf = (x, y, angle, size) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)}) scale(${n(size / 10) / 10})">`
  + `<path d="M0 0C20-32 65-34 100 0C65 34 20 32 0 0Z" fill="${pick(greens)}"/><path d="M0 0H88M28 0l16-13M28 0l16 13M52 0l14-11M52 0l14 11" stroke="#d3e0b0" stroke-width="2.5" opacity=".55"/></g>`;
const quad = (t, a, b, c) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
const curves = [[[-5, 30], [120, 25], [200, 80]], [[200, 80], [280, 135], [330, 130]], [[-5, 60], [50, 110], [60, 180]], [[60, 180], [70, 250], [95, 290]]];
for (const [a, b, c] of curves) {
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5, d = t + 0.02;
    const x = quad(t, a[0], b[0], c[0]), y = quad(t, a[1], b[1], c[1]);
    const along = Math.atan2(quad(d, a[1], b[1], c[1]) - y, quad(d, a[0], b[0], c[0]) - x) * 180 / Math.PI;
    for (const side of [-1, 1]) branch += leaf(x, y, along + side * between(38, 65), between(48, 78));
  }
}
branch += leaf(330, 130, 5, 70) + leaf(95, 290, 70, 70);
writeFileSync('src/shell/art/branch.svg', svg(420, 380, branch));

/** One seed on its little parachute. */
let tuft = '';
for (let i = -4; i <= 4; i++) tuft += `M20 22L${n(20 + Math.sin(i * 0.33) * 18)} ${n(22 - Math.cos(i * 0.33) * 18)}`;
writeFileSync('src/shell/art/seed.svg', svg(40, 40, `<path d="${tuft}" stroke="#fff" stroke-width="1.6"/><path d="M20 22V35" stroke="#fff" stroke-width="1.2"/><path d="M20 34v4" stroke="#8a6a3c" stroke-width="3"/>`));

/** The app icon: one bold dandelion, readable at small sizes. Everything important stays in the middle 80%. */
function icon(cornerRadius) {
  let hairs = '', tufts = '';
  for (const [count, d, offset] of [[18, 128, 0], [12, 84, 0.26], [6, 42, 0]]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + offset;
      const x = 256 + Math.cos(a) * d, y = 208 + Math.sin(a) * d;
      hairs += `M256 208L${n(x)} ${n(y)}`;
      for (const turn of [-0.75, 0, 0.75]) tufts += `M${n(x)} ${n(y)}l${n(Math.cos(a + turn) * 22)} ${n(Math.sin(a + turn) * 22)}`;
    }
  }
  const leaves = [[-1, 150, -128, '#7f9f58'], [1, 150, 128, '#7f9f58'], [-1, 185, -62, '#94b06a'], [1, 185, 62, '#94b06a']]
    .map(([, length, lean, color]) => dandelionLeaf(256 + lean * 0.35, 512, length, lean, color)).join('');
  return svg(512, 512, `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#668a4c"/><stop offset="1" stop-color="#324a26"/></linearGradient></defs>`
    + `<rect width="512" height="512" rx="${cornerRadius}" fill="url(#g)"/><path d="M256 208Q262 360 250 512" stroke="#b6cb88" stroke-width="13"/>${leaves}`
    + `<circle cx="256" cy="208" r="146" fill="#fff" opacity=".2"/><path d="${hairs}" stroke="#fff" stroke-width="4" opacity=".75"/>`
    + `<path d="${tufts}" stroke="#fff" stroke-width="8"/><circle cx="256" cy="208" r="20" fill="#b59a68"/>`);
}
const png = (name, source, width) => writeFileSync(`public/${name}.png`, new Resvg(source, { fitTo: { mode: 'width', value: width } }).render().asPng());
const rounded = icon(110), square = icon(0);
writeFileSync('public/icon.svg', rounded);
png('icon-192', rounded, 192);
png('icon-512', rounded, 512);
png('icon-maskable-512', square, 512);
png('apple-touch-icon', square, 180);
