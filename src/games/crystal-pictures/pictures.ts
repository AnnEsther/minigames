import { all, both, dots, oval, pair, poly, rect, type Shape } from '../../shared/shapes';
import { UNMARKED, type Picture } from './core/kit';

type Layer = [string, ...Shape[]];

/** Draws layers of colored shapes, later over earlier. Use 'none' to rub gems out again. */
function draw(id: string, name: string, w: number, h: number, paper: string, colors: Record<string, string>, layers: Layer[]): Picture {
  const names = Object.keys(colors);
  const unit = Math.max(w, h) / 2;
  const cells = Array.from({ length: w * h }, (_, i) => {
    const x = ((i % w) + 0.5 - w / 2) / unit;
    const y = (Math.floor(i / w) + 0.5 - h / 2) / unit;
    let color = UNMARKED;
    for (const [c, ...shapes] of layers) if (shapes.some((s) => s(x, y))) color = names.indexOf(c);
    return color;
  });
  const used = [...new Set(cells)].filter((c) => c !== UNMARKED).sort((a, b) => a - b);
  return {
    id, name, w, h, paper,
    colors: used.map((c) => ({ name: names[c]!, hex: colors[names[c]!]! })),
    cells: cells.map((c) => (c === UNMARKED ? UNMARKED : used.indexOf(c))),
  };
}

const not = (s: Shape): Shape => (x, y) => !s(x, y);
/** Petals around a point: `inner` to `outer` from the middle, with `count` rounded tips. */
const petals = (cx: number, cy: number, count: number, inner: number, outer: number, turn = 0): Shape => (x, y) => {
  const d = Math.hypot(x - cx, y - cy);
  const wave = Math.abs(Math.cos(((Math.atan2(y - cy, x - cx) + turn) * count) / 2));
  return d <= inner + (outer - inner) * wave;
};

const berry: Shape = (x, y) => y > -0.45 && Math.abs(x) < 0.8 * Math.sqrt(Math.max(0, 1 - ((y + 0.2) / 1.17) ** 2)) * (y > -0.2 ? 1 : Math.sqrt(Math.max(0, 1 - ((y + 0.2) / 0.32) ** 2)));
const cap: Shape = both(oval(0, 0.02, 0.92, 0.86), (_, y) => y < 0.1);
const wingTop = pair(oval(0.52, -0.36, 0.46, 0.5));
const wingLow = pair(oval(0.4, 0.42, 0.36, 0.42));
const foxFace: Shape = (x, y) => y > -0.4 && y < 0.78 && Math.abs(x) < (y < 0.05 ? 0.66 : 0.66 * Math.sqrt(Math.max(0, 1 - ((y - 0.05) / 0.76) ** 2)));
const hill = (base: number, height: number, shift: number): Shape => (x, y) => y > base - height * Math.cos(x * 1.9 + shift);

export const pictures: Picture[] = [
  draw('strawberry', 'Strawberry', 18, 20, '#fbe9e7', {
    'ruby red': '#d81f3a', 'dark red': '#9d1230', 'coral pink': '#ff6f77', gold: '#ffd257', 'leaf green': '#3f9b46', 'pale green': '#93cf5f',
  }, [
    ['ruby red', berry],
    ['dark red', both(berry, (x, y) => x > 0.36 - y * 0.32)],
    ['coral pink', both(berry, oval(-0.4, -0.05, 0.2, 0.3))],
    ['gold', dots([-0.28, 0.3], [0.05, 0.05], [0.4, 0.15], [0.1, 0.5], [-0.05, 0.78], [-0.55, 0.12], [0.3, -0.18], [-0.12, -0.18])(0.055)],
    ['leaf green', poly([-0.68, -0.32], [-0.3, -0.66], [0.3, -0.66], [0.68, -0.32], [0.32, -0.38], [0.17, -0.12], [0, -0.38], [-0.17, -0.12], [-0.32, -0.38])],
    ['pale green', poly([-0.45, -0.42], [-0.2, -0.64], [0, -0.45]), rect(-0.05, -1, 0.05, -0.6)],
  ]),
  draw('toadstool', 'Toadstool', 22, 22, '#e6efd9', {
    'ruby red': '#dc2738', 'dark red': '#9c1531', white: '#ffffff', cream: '#f5e3bd', caramel: '#c99a62', 'leaf green': '#45943f', 'pale green': '#9bcf63', lilac: '#b997e8', gold: '#ffd04d',
  }, [
    ['leaf green', (x, y) => y > 0.8 + 0.06 * Math.sin(x * 9), pair(poly([0.35, 0.85], [0.95, 0.3], [0.7, 0.9]))],
    ['pale green', pair(poly([0.5, 0.95], [0.72, 0.42], [0.62, 0.95]))],
    ['cream', poly([-0.24, 0], [0.24, 0], [0.32, 0.9], [-0.32, 0.9])],
    ['caramel', poly([0.06, 0.05], [0.24, 0.05], [0.32, 0.9], [0.14, 0.9]), rect(-0.6, 0.06, 0.6, 0.16)],
    ['ruby red', cap],
    ['dark red', both(cap, (x, y) => x * 0.75 + y * 0.6 > 0.42), both(cap, rect(-1, 0.01, 1, 0.1))],
    ['white', both(cap, oval(-0.42, -0.3, 0.19)), both(cap, oval(0.2, -0.55, 0.16)), both(cap, oval(0.52, -0.16, 0.14)), both(cap, oval(0.03, -0.1, 0.1)), both(cap, oval(-0.76, -0.06, 0.08))],
    ['lilac', dots([-0.72, 0.62], [0.88, 0.62])(0.1)],
    ['gold', dots([-0.72, 0.62], [0.88, 0.62])(0.045)],
  ]),
  draw('sunflower', 'Sunflower', 26, 28, '#dff0f7', {
    gold: '#ffc21f', lemon: '#ffe86b', amber: '#ee8a1c', chocolate: '#4d2a17', chestnut: '#8d5127', 'leaf green': '#35843c', 'pale green': '#88c057',
  }, [
    ['leaf green', rect(-0.05, 0.3, 0.05, 1), oval(-0.36, 0.76, 0.34, 0.15), oval(0.36, 0.86, 0.32, 0.13)],
    ['pale green', oval(-0.36, 0.71, 0.26, 0.06), oval(0.36, 0.81, 0.24, 0.06)],
    ['amber', petals(0, -0.22, 14, 0.5, 0.75)],
    ['gold', petals(0, -0.22, 14, 0.4, 0.75, Math.PI / 14)],
    ['lemon', both(petals(0, -0.22, 14, 0.18, 0.66, Math.PI / 14), not(oval(0, -0.22, 0.42)))],
    ['chestnut', oval(0, -0.22, 0.35)],
    ['chocolate', oval(0, -0.22, 0.26)],
    ['chestnut', both(oval(0, -0.22, 0.2), (x, y) => (Math.floor((x + 1) * 13) + Math.floor((y + 1) * 13)) % 2 === 0)],
  ]),
  draw('butterfly', 'Butterfly', 30, 28, '#f3e9f7', {
    midnight: '#1d1a3f', sapphire: '#2354c4', azure: '#36a5e8', aqua: '#7fe3e0', amethyst: '#8a44c9', orchid: '#dd86e6', white: '#ffffff', gold: '#ffd04d',
  }, [
    ['midnight', wingTop, wingLow, pair(poly([0.05, -0.5], [0.24, -0.95], [0.3, -0.92], [0.08, -0.42]))],
    ['sapphire', pair(oval(0.53, -0.36, 0.38, 0.42))],
    ['azure', pair(oval(0.5, -0.33, 0.28, 0.32))],
    ['aqua', pair(oval(0.44, -0.29, 0.16, 0.2))],
    ['amethyst', pair(oval(0.4, 0.42, 0.28, 0.34))],
    ['orchid', pair(oval(0.38, 0.39, 0.18, 0.23))],
    ['gold', pair(oval(0.38, 0.4, 0.08, 0.1))],
    ['midnight', both(wingTop, pair((x, y) => Math.abs(y + 0.3 + (x - 0.1) * 0.55) < 0.03 && x > 0.2)), oval(0, 0.02, 0.075, 0.56), oval(0, -0.52, 0.09)],
    ['white', pair(dots([0.86, -0.56], [0.92, -0.32], [0.86, -0.1], [0.66, 0.62], [0.52, 0.75])(0.045))],
  ]),
  draw('fox', 'Little Fox', 30, 30, '#e8e4d6', {
    dusk: '#3b4a86', indigo: '#26305f', copper: '#e2701f', rust: '#a8431a', apricot: '#ffa857', white: '#ffffff', silver: '#c9d3e4', black: '#1c1719', 'forest green': '#2d6b42', moon: '#ffe89a',
  }, [
    ['indigo', all],
    ['dusk', (x, y) => y > -0.45 + 0.1 * Math.sin(x * 4)],
    ['moon', both(oval(0.72, -0.72, 0.2), not(oval(0.62, -0.78, 0.17)))],
    ['silver', dots([-0.82, -0.82], [-0.2, -0.9], [0.25, -0.7], [-0.9, -0.3], [0.92, -0.25])(0.045)],
    ['forest green', (x, y) => y > 0.72 + 0.12 * Math.abs(Math.sin(x * 7))],
    ['rust', pair(poly([0.12, -0.35], [0.62, -0.92], [0.72, 0]))],
    ['black', pair(poly([0.45, -0.7], [0.62, -0.92], [0.66, -0.58]))],
    ['apricot', pair(poly([0.32, -0.36], [0.55, -0.64], [0.6, -0.22]))],
    ['copper', foxFace],
    ['rust', both(foxFace, pair((x, y) => x > 0.54 && y < 0.3)), rect(-0.06, -0.4, 0.06, -0.12)],
    ['white', both(foxFace, pair((x, y) => y > 0.12 + Math.max(0, 0.3 - x) * 0.5 && x > 0.1)), both(foxFace, (x, y) => y > 0.5 && Math.abs(x) < 0.2)],
    ['silver', both(foxFace, pair((x, y) => y > 0.44 && x > 0.24))],
    ['black', pair(oval(0.32, 0.05, 0.09, 0.11)), oval(0, 0.6, 0.12, 0.09)],
    ['white', pair(oval(0.345, 0, 0.036))],
  ]),
  draw('cottage', 'Moonlit Cottage', 36, 34, '#dfe4ee', {
    midnight: '#182049', indigo: '#33407f', violet: '#6a5aa8', moon: '#fff1b0', white: '#ffffff', 'pine green': '#1f5a3d', 'leaf green': '#4a9447', 'pale green': '#9fca62',
    thatch: '#b98243', walnut: '#6d4223', plaster: '#f3e2c2', lamplight: '#ffb52e', rose: '#ef6f8f', slate: '#7f8ba3',
  }, [
    ['midnight', all],
    ['indigo', (x, y) => y > -0.52 + 0.08 * Math.sin(x * 5)],
    ['violet', (x, y) => y > -0.12 + 0.08 * Math.sin(x * 4 + 1)],
    ['moon', oval(-0.6, -0.6, 0.21)],
    ['white', oval(-0.65, -0.65, 0.09), dots([-0.2, -0.8], [0.15, -0.62], [0.5, -0.84], [0.86, -0.6], [-0.92, -0.3], [0.7, -0.4])(0.035)],
    ['pine green', hill(0.42, 0.14, 0.6), ...[[-0.8, 0.5], [0.84, 0.46]].map(([x, y]) => poly([x! - 0.2, y!], [x!, y! - 0.72], [x! + 0.2, y!]))],
    ['leaf green', hill(0.62, 0.1, -0.5)],
    ['pale green', hill(0.86, 0.06, 1.4)],
    ['slate', rect(0.22, -0.4, 0.36, 0)],
    ['plaster', rect(-0.44, 0.08, 0.5, 0.62)],
    ['thatch', poly([-0.62, 0.14], [-0.34, -0.3], [0.4, -0.3], [0.68, 0.14])],
    ['walnut', poly([-0.62, 0.15], [-0.58, 0.07], [0.64, 0.07], [0.68, 0.15]), rect(-0.06, 0.26, 0.14, 0.62), rect(-0.34, 0.24, -0.14, 0.46), rect(0.22, 0.24, 0.42, 0.46)],
    ['lamplight', rect(-0.3, 0.28, -0.18, 0.42), rect(0.26, 0.28, 0.38, 0.42), oval(0.09, 0.46, 0.03)],
    ['slate', (x, y) => y > 0.62 && Math.abs(x - 0.04 - (y - 0.62) * 0.5) < 0.07 + (y - 0.62) * 0.16],
    ['rose', dots([-0.42, 0.62], [-0.3, 0.66], [-0.18, 0.62], [0.28, 0.64], [0.42, 0.62], [-0.66, 0.78], [0.72, 0.8], [-0.36, 0.86])(0.045)],
  ]),
];
