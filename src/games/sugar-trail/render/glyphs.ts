export const GLYPH_COUNT = 10;

/** One simple shape per color, for telling colors apart without relying on hue. Uses the current fill and stroke. */
export function drawGlyph(c: CanvasRenderingContext2D, index: number, x: number, y: number, r: number): void {
  const polygon = (sides: number, turn: number, inner = 1) => {
    const points = inner === 1 ? sides : sides * 2;
    c.beginPath();
    for (let i = 0; i < points; i++) {
      const radius = i % 2 && inner !== 1 ? r * inner : r;
      const a = turn + (i / points) * Math.PI * 2;
      c.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    }
    c.closePath();
    c.fill();
  };
  const up = -Math.PI / 2;
  c.lineWidth = r * 0.45;
  switch (index % GLYPH_COUNT) {
    case 0: c.beginPath(); c.arc(x, y, r * 0.85, 0, Math.PI * 2); c.fill(); break;
    case 1: polygon(3, up); break;
    case 2: c.fillRect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5); break;
    case 3: polygon(5, up, 0.42); break;
    case 4: c.beginPath(); c.arc(x, y, r * 0.7, 0, Math.PI * 2); c.stroke(); break;
    case 5: c.fillRect(x - r * 0.25, y - r, r * 0.5, r * 2); c.fillRect(x - r, y - r * 0.25, r * 2, r * 0.5); break;
    case 6: polygon(4, up); break;
    case 7: c.fillRect(x - r * 0.9, y - r * 0.75, r * 1.8, r * 0.5); c.fillRect(x - r * 0.9, y + r * 0.25, r * 1.8, r * 0.5); break;
    case 8: polygon(3, -up); break;
    default: c.beginPath(); c.arc(x, y, r * 0.9, 0, Math.PI); c.fill();
  }
}
