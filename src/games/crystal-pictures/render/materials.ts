import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, BackSide, DoubleSide, Vector3, type Texture, type WebGLRenderer,
} from 'three';
import { createRng } from '../../../shared/rng';
import { SYMBOLS, UNMARKED, type Picture } from '../core/kit';

/** Radius of a gem, where one spot is 1 wide. */
export const GEM_RADIUS = 0.475;

/** A flat-backed rhinestone: a table on top and three rings of facets around it. */
/** `whole` includes the sides below the widest part, which can't be seen on a gem that lies in glue. */
export function gemGeometry(whole = true): BufferGeometry {
  const random = createRng(12);
  const sides = 8;
  const ring = (radius: number, height: number, shift: number, count = sides): Vector3[] =>
    Array.from({ length: count }, (_, i) => {
      const a = ((i + shift) / count) * Math.PI * 2;
      return new Vector3(Math.cos(a) * radius * GEM_RADIUS, height * GEM_RADIUS, Math.sin(a) * radius * GEM_RADIUS);
    });
  const base = ring(1, 0, 0, 16);
  const girdle = ring(1, 0.16, 0, 16);
  const crown = ring(0.8, 0.52, 0.5);
  const table = ring(0.52, 0.72, 0);
  const middle = new Vector3(0, 0.72 * GEM_RADIUS, 0);
  const points: number[] = [];
  const shades: number[] = [];
  // Uneven facet brightness stands in for light bouncing around inside the stone.
  const facet = (shade: number, ...corners: Vector3[]) => corners.forEach((v) => {
    points.push(v.x, v.y, v.z);
    shades.push(shade * 0.8, shade * 0.8, shade * 0.8);
  });
  const glint = (from: number, to: number) => from + random() * (to - from);
  for (let i = 0; whole && i < 16; i++) {
    const j = (i + 1) % 16;
    facet(0.6, base[i]!, girdle[i]!, girdle[j]!);
    facet(0.6, base[i]!, girdle[j]!, base[j]!);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const g = i * 2;
    facet(glint(0.6, 1.1), girdle[g]!, crown[i]!, girdle[g + 1]!);
    facet(glint(0.6, 1.1), girdle[g + 1]!, crown[i]!, girdle[(g + 2) % 16]!);
    facet(glint(0.5, 0.9), girdle[(g + 2) % 16]!, crown[i]!, crown[j]!);
    facet(glint(0.8, 1.3), table[i]!, table[j]!, crown[i]!);
    facet(glint(0.65, 1.05), table[j]!, crown[j]!, crown[i]!);
    facet(glint(0.85, 1.2), middle, table[j]!, table[i]!);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(shades), 3));
  shape.computeVertexNormals();
  return shape;
}

export const gemMaterial = (): MeshStandardMaterial =>
  new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.07, metalness: 0.3, envMapIntensity: 0.7, side: DoubleSide });

/** A dark room full of small lamps. Facets catch one lamp or another, which is what makes gems twinkle. */
export function lampRoom(renderer: WebGLRenderer): Texture {
  const random = createRng(5);
  const room = new Scene();
  const bulb = new SphereGeometry(1, 10, 8);
  const wall = new Mesh(new SphereGeometry(30, 24, 16), new MeshBasicMaterial({ color: new Color(0.32, 0.31, 0.34), side: BackSide }));
  room.add(wall);
  for (let i = 0; i < 46; i++) {
    const y = 0.1 + random() * 0.9;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const power = 6 + random() * 22;
    const tint = new Color().setHSL(random() < 0.6 ? 0.11 : random(), 0.45, 0.8).multiplyScalar(power);
    const lamp = new Mesh(bulb, new MeshBasicMaterial({ color: tint }));
    lamp.position.set(Math.cos(a) * r * 20, y * 20, Math.sin(a) * r * 20);
    lamp.scale.setScalar(0.5 + random() * 1.5);
    room.add(lamp);
  }
  const maker = new PMREMGenerator(renderer);
  const texture = maker.fromScene(room, 0, 0.1, 60).texture;
  maker.dispose();
  room.traverse((o) => o instanceof Mesh && (o.material as MeshBasicMaterial).dispose());
  bulb.dispose();
  wall.geometry.dispose();
  return texture;
}

/** Blank canvas around the picture, in spots. The key is printed in the bottom part. */
export const MARGIN = 1.2;
export const KEY_HEIGHT = 2.6;

/** The printed canvas: a tinted circle with a symbol on every spot, and the color key underneath. */
export function printPicture(picture: Picture): CanvasTexture {
  const { w, h } = picture;
  const wide = w + MARGIN * 2, tall = h + MARGIN + KEY_HEIGHT;
  const unit = Math.min(84, 4096 / Math.max(wide, tall));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wide * unit);
  canvas.height = Math.round(tall * unit);
  const c = canvas.getContext('2d')!;
  c.scale(unit, unit);
  c.fillStyle = '#fbfaf5';
  c.fillRect(0, 0, wide, tall);
  c.fillStyle = picture.paper;
  c.fillRect(MARGIN, MARGIN, w, h);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const mark = (x: number, y: number, r: number, color: number) => {
    const tint = new Color(picture.colors[color]!.hex);
    c.fillStyle = `#${tint.clone().lerp(new Color('#ffffff'), 0.55).getHexString()}`;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#2b1c1240';
    c.lineWidth = 0.03;
    c.stroke();
    c.fillStyle = '#2b1c12';
    c.font = `700 ${r * 1.25}px "Averia Serif Libre", Georgia, serif`;
    c.fillText(SYMBOLS[color]!, x, y + r * 0.08);
  };
  picture.cells.forEach((color, i) => {
    if (color !== UNMARKED) mark(MARGIN + (i % w) + 0.5, MARGIN + Math.floor(i / w) + 0.5, 0.46, color);
  });
  const step = Math.min(2.2, w / picture.colors.length);
  picture.colors.forEach((_, i) => mark(wide / 2 + (i - (picture.colors.length - 1) / 2) * step, tall - KEY_HEIGHT / 2, Math.min(0.55, step * 0.45), i));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The protective film. `peel` runs from 0 (flat) to 1 (rolled right off the corner). */
export function filmMesh(width: number, height: number, peel: { value: number }): Mesh<PlaneGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    uniforms: { peel, reach: { value: (width + height) / 2 } },
    transparent: true, depthWrite: false, side: DoubleSide,
    vertexShader: `
      uniform float peel; uniform float reach; varying float curl; varying vec2 at;
      void main() {
        vec3 p = position; at = p.xz;
        vec2 way = normalize(vec2(1.0, 1.0));
        float along = dot(p.xz, way);
        float edge = mix(reach * 0.72, -reach * 1.05, peel);
        float past = max(0.0, along - edge);
        float radius = 1.1 + peel * 1.2;
        float turn = min(past / radius, 3.3);
        float after = past - turn * radius;
        float moved = sin(turn) * radius + cos(turn) * after;
        p.xz += way * (moved - past);
        p.y += (1.0 - cos(turn)) * radius + sin(turn) * after;
        curl = sin(turn);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float peel; varying float curl; varying vec2 at;
      void main() {
        float shine = pow(0.5 + 0.5 * sin(at.x * 0.45 + at.y * 0.8), 14.0) * 0.25;
        gl_FragColor = vec4(vec3(1.0), 0.2 + shine + 0.45 * abs(curl));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(width, height, 70, 70).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  return mesh;
}
