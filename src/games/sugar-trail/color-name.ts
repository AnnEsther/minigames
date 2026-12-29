const NAMES: [string, string][] = [
  ['red', '#e23c4b'], ['pink', '#ff9cbb'], ['cream', '#fff6e6'], ['green', '#4caf50'], ['dark green', '#2b6f3a'],
  ['lime', '#b4dd4c'], ['yellow', '#ffc933'], ['blue', '#3f8ae0'], ['navy', '#2f4a8e'], ['teal', '#3cc4c0'],
  ['black', '#4a3a44'], ['orange', '#f58a2c'], ['brown', '#a5683a'], ['purple', '#8e5bd0'], ['gray', '#9aa5b1'],
];
const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Closest everyday name for a color, for screen readers. */
export function colorName(hex: string): string {
  const [r, g, b] = channels(hex) as [number, number, number];
  let best = '';
  let distance = Infinity;
  for (const [name, sample] of NAMES) {
    const [r2, g2, b2] = channels(sample) as [number, number, number];
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < distance) [best, distance] = [name, d];
  }
  return best;
}
