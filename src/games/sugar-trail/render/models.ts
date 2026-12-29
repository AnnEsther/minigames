import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DataTexture, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DARK_WOOD, drawWood, type WoodStyle } from '../../../shared/wood';
import { drawGlyph, GLYPH_COUNT } from './glyphs';

/** Fine random grain that makes the cubes look like pressed sugar. */
export function sugarMaterial(): MeshStandardMaterial {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = 150 + Math.random() * 105;
    data.set([v, v, v, 255], i * 4);
  }
  const grain = new DataTexture(data, size, size);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.needsUpdate = true;
  return new MeshStandardMaterial({ bumpMap: grain, bumpScale: 1.2, roughnessMap: grain, roughness: 0.75 });
}

export const cubeGeometry = (): BufferGeometry => new RoundedBoxGeometry(0.96, 0.8, 0.96, 1, 0.1);

/** Low-poly ant facing +z, about one unit long. `leg` drives the walking motion in the shader. */
export function antGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const add = (g: BufferGeometry, leg = 0) => {
    const plain = g.index ? g.toNonIndexed() : g;
    plain.deleteAttribute('uv');
    plain.setAttribute('leg', new BufferAttribute(new Float32Array(plain.getAttribute('position').count).fill(leg), 1));
    parts.push(plain);
  };
  add(new SphereGeometry(0.2, 8, 6).scale(1, 0.85, 1.25).translate(0, 0.24, -0.3));
  add(new SphereGeometry(0.13, 7, 5).scale(1, 0.9, 1.2).translate(0, 0.23, 0));
  add(new SphereGeometry(0.16, 8, 6).translate(0, 0.27, 0.27));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const leg = new CylinderGeometry(0.022, 0.015, 0.4, 4)
        .rotateZ(side * 1.05).translate(side * 0.24, 0.13, 0).rotateY(side * (i - 1) * -0.45).translate(0, 0, (i - 1) * 0.09);
      add(leg, (i + (side > 0 ? 1 : 0)) % 2 ? 1 : -1);
    }
    add(new CylinderGeometry(0.012, 0.012, 0.22, 3).rotateX(0.9).rotateY(side * 0.45).translate(side * 0.09, 0.4, 0.42));
  }
  return mergeGeometries(parts)!;
}

export function antMaterial(time: { value: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.45 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float leg;\nuniform float time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float step = sin(time * 26.0 + float(gl_InstanceID) * 1.7) * leg;
        transformed.z += step * 0.09;
        transformed.y += max(step, 0.0) * 0.05;`);
  };
  return material;
}

/** Flat white symbols, one per instance, picked from a strip texture by the `glyph` attribute. */
export function glyphMaterial(): MeshBasicMaterial {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size * GLYPH_COUNT;
  canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = c.strokeStyle = '#fff';
  for (let i = 0; i < GLYPH_COUNT; i++) drawGlyph(c, i, (i + 0.5) * size, size / 2, size * 0.32);
  const map = new CanvasTexture(canvas);
  map.anisotropy = 4;
  const material = new MeshBasicMaterial({ map, transparent: true, opacity: 0.75, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glyph;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.x = (vMapUv.x + glyph) / ${GLYPH_COUNT}.0;`);
  };
  return material;
}

export function hillModel(): Group {
  const group = new Group();
  const soil = new Mesh(new ConeGeometry(0.62, 0.5, 18, 1).translate(0, 0.25, 0), new MeshStandardMaterial({ color: '#9a6a3f', roughness: 1 }));
  const hole = new Mesh(new SphereGeometry(0.24, 14, 8).scale(1, 0.5, 1), new MeshStandardMaterial({ color: '#2a1a10', roughness: 1 }));
  hole.position.y = 0.42;
  group.add(soil, hole);
  return group;
}

export const relativeLuminance = (hex: string): number => {
  const { r, g, b } = new Color(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function woodMaterial(style: WoodStyle): MeshStandardMaterial {
  const map = new CanvasTexture(drawWood(1024, style));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new MeshStandardMaterial({ map, roughness: 0.9 });
}

/** The parts every ant box shares: a wooden crate and the colored lid set into it. */
export const crateParts = () => ({ crate: boxGeometry(), lid: new RoundedBoxGeometry(1.38, 0.2, 1.03, 2, 0.08).translate(0, 0.78, 0), wood: woodMaterial(DARK_WOOD) });
export type CrateParts = ReturnType<typeof crateParts>;

/** A wooden crate of ants with its count printed on the colored lid. */
export class BoxModel {
  readonly group = new Group();
  private readonly canvas = document.createElement('canvas');
  private readonly texture: CanvasTexture;
  private readonly label: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly paint: MeshStandardMaterial;
  private shown = '';

  constructor(parts: CrateParts, private readonly color: string, private readonly glyph: number) {
    this.canvas.width = this.canvas.height = 128;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.paint = new MeshStandardMaterial({ color, roughness: 0.55 });
    const body = new Mesh(parts.crate, parts.wood);
    body.castShadow = true;
    this.label = new Mesh(new PlaneGeometry(1.05, 1.05), new MeshBasicMaterial({ map: this.texture, transparent: true }));
    this.label.rotation.x = -Math.PI / 2;
    this.label.position.y = 0.89;
    this.group.add(body, new Mesh(parts.lid, this.paint), this.label);
  }

  setCount(count: number, symbols: boolean): void {
    const key = `${count}${symbols}`;
    if (key === this.shown) return;
    this.shown = key;
    const c = this.canvas.getContext('2d')!;
    c.clearRect(0, 0, 128, 128);
    c.fillStyle = c.strokeStyle = relativeLuminance(this.color) > 0.3 ? '#2b1c12' : '#ffffff';
    c.font = '800 ' + (symbols ? 60 : 76) + 'px "Averia Serif Libre", Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(count), 64, symbols ? 42 : 70);
    if (symbols) drawGlyph(c, this.glyph, 64, 98, 20);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.paint.dispose();
    this.label.geometry.dispose();
    this.label.material.dispose();
    this.texture.dispose();
  }
}

export const boxGeometry = (): BufferGeometry => new RoundedBoxGeometry(1.6, 0.8, 1.25, 2, 0.14).translate(0, 0.4, 0);
