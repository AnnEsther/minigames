import { BufferAttribute, BufferGeometry, CanvasTexture, ExtrudeGeometry, Shape, SRGBColorSpace } from 'three';
import type { Cut } from '../core/cut';
import { THICK } from '../core/pile';

/** Share of the texture's width used for the picture. The rest is plain cardboard for the sides and backs. */
const PICTURE = 0.96;

/** The picture, trimmed to whole square pieces, with cardboard beside it. */
export function pieceTexture(picture: HTMLCanvasElement, cut: Cut): CanvasTexture {
  const unit = Math.min(picture.width / cut.cols, picture.height / cut.rows);
  const w = unit * cut.cols, h = unit * cut.rows;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w / PICTURE);
  canvas.height = Math.round(h);
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#b7a589';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#8f9d8b';
  c.fillRect(0, canvas.height / 2, canvas.width, canvas.height / 2);
  c.drawImage(picture, (picture.width - w) / 2, (picture.height - h) / 2, w, h, 0, 0, w, h);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** One piece lying flat with the picture up, its middle at the origin. */
export function pieceGeometry(cut: Cut, piece: number): BufferGeometry {
  const bevel = 0.025;
  const shape = new Shape();
  // Drawn with y upwards, so the outline is mirrored here and laid down below.
  cut.outline(piece).forEach((p, i) => (i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y)));
  const solid = new ExtrudeGeometry(shape, { depth: THICK - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, steps: 1 });
  solid.translate(0, 0, bevel - THICK / 2).rotateX(-Math.PI / 2);
  const position = solid.getAttribute('position'), normal = solid.getAttribute('normal');
  const { col, row } = cut.place(piece);
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const up = normal.getY(i);
    const onPicture = up > 0.3;
    uv[i * 2] = onPicture ? ((position.getX(i) + 0.5 + col) / cut.cols) * PICTURE : (1 + PICTURE) / 2;
    uv[i * 2 + 1] = onPicture ? 1 - (position.getZ(i) + 0.5 + row) / cut.rows : up < -0.3 ? 0.25 : 0.75;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** Draws one loose piece, seen from above. */
export function drawPiece(canvas: HTMLCanvasElement, picture: HTMLCanvasElement, cut: Cut, piece: number): void {
  const size = 128, scale = size / 1.64;
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const { col, row } = cut.place(piece);
  const shape = new Path2D();
  for (const p of cut.outline(piece)) shape.lineTo(size / 2 + p.x * scale, size / 2 + p.y * scale);
  shape.closePath();
  c.save();
  c.shadowColor = '#1c1008a0';
  c.shadowBlur = 5;
  c.shadowOffsetY = 3;
  c.fillStyle = '#b7a589';
  c.fill(shape);
  c.restore();
  c.save();
  c.clip(shape);
  const unit = Math.min(picture.width / cut.cols, picture.height / cut.rows);
  const left = (picture.width - unit * cut.cols) / 2, top = (picture.height - unit * cut.rows) / 2;
  const across = size / scale;
  c.drawImage(picture, left + (col + 0.5 - across / 2) * unit, top + (row + 0.5 - across / 2) * unit, across * unit, across * unit, 0, 0, size, size);
  c.restore();
  c.strokeStyle = '#ffffff70';
  c.lineWidth = 1.5;
  c.stroke(shape);
}

/** Draws the cuts over a flat picture, for the preview. */
export function drawCuts(c: CanvasRenderingContext2D, cut: Cut, width: number, height: number): void {
  const x = width / cut.cols, y = height / cut.rows;
  c.beginPath();
  for (let piece = 0; piece < cut.count; piece++) {
    const { col, row } = cut.place(piece);
    cut.outline(piece).forEach((p, i) => {
      const at = [(p.x + 0.5 + col) * x, (p.y + 0.5 + row) * y] as const;
      if (i) c.lineTo(...at);
      else c.moveTo(...at);
    });
    c.closePath();
  }
  c.strokeStyle = '#ffffff8c';
  c.lineWidth = 2.4;
  c.stroke();
  c.strokeStyle = '#1c1008b3';
  c.lineWidth = 1;
  c.stroke();
}
