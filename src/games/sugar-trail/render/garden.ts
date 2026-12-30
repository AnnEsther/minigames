import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng, type Rng } from '../../../shared/rng';
import type { WoodStyle } from '../../../shared/wood';
import { BOARD, type Layout } from './layout';
import { woodMaterial } from './models';

const FLOWERS = 90;
const LEAVES = 420;
/** Boards are raised a little; their tops are at height 0, where the ants walk. */
const GROUND = -0.2;
const UP = new Vector3(0, 1, 0);

/** Joins shapes into one, painting each a flat color. */
function paintAndMerge(parts: [BufferGeometry, string][]): BufferGeometry {
  return mergeGeometries(parts.map(([shape, hex]) => {
    const plain = shape.index ? shape.toNonIndexed() : shape;
    plain.deleteAttribute('uv');
    const { r, g, b } = new Color(hex);
    const count = plain.getAttribute('position').count;
    plain.setAttribute('color', new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => [r, g, b][i % 3]!), 3));
    return plain;
  }))!;
}

/** A dandelion gone to seed: a white ball of fine hairs, one unit tall. */
function dandelionGeometry(): BufferGeometry {
  const parts: [BufferGeometry, string][] = [
    [new CylinderGeometry(0.018, 0.028, 0.8, 5).translate(0, 0.4, 0), '#a7bd74'],
    [new IcosahedronGeometry(0.055, 1).translate(0, 0.8, 0), '#b59a68'],
  ];
  const turn = new Quaternion();
  const count = 64;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    turn.setFromUnitVectors(UP, new Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r));
    const hair = new CylinderGeometry(0.004, 0.004, 0.2, 3, 1, true).translate(0, 0.13, 0).applyQuaternion(turn).translate(0, 0.8, 0);
    const tuft = new CylinderGeometry(0.052, 0.006, 0.05, 5, 1, true).translate(0, 0.24, 0).applyQuaternion(turn).translate(0, 0.8, 0);
    parts.push([hair, '#ffffff'], [tuft, '#ffffff']);
  }
  return paintAndMerge(parts);
}

/** A jagged leaf lying along +z, arching up and back down, one unit long. */
function leafGeometry(): BufferGeometry {
  const steps = 8;
  const points: number[] = [];
  const row = (i: number): [Vector3, Vector3, Vector3] => {
    const t = i / steps;
    const w = i === steps ? 0 : Math.sin(Math.PI * (t * 0.8 + 0.14)) * (i % 2 ? 0.2 : 0.11);
    const y = Math.sin(t * Math.PI * 0.85) * 0.28;
    return [new Vector3(-w, y + w * 0.35, t), new Vector3(0, y, t), new Vector3(w, y + w * 0.35, t)];
  };
  for (let i = 0; i < steps; i++) {
    const [a, b, c] = row(i);
    const [d, e, f] = row(i + 1);
    for (const v of [a, d, b, b, d, e, b, e, c, c, e, f]) points.push(v.x, v.y, v.z);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.computeVertexNormals();
  return shape;
}

function grassTexture(): CanvasTexture {
  const size = 512;
  const random = createRng(4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#5f8145';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const x = random() * size, y = random() * size, dx = (random() - 0.5) * 12, dy = -6 - random() * 14;
    c.strokeStyle = `hsl(${88 + random() * 22} ${28 + random() * 16}% ${28 + random() * 20}% / .55)`;
    c.lineWidth = 1 + random() * 1.6;
    // Blades that cross an edge are drawn on both sides, so the tiles join up.
    for (const ox of [0, size]) for (const oy of [0, size]) {
      c.beginPath();
      c.moveTo(x - ox + 6, y + oy);
      c.lineTo(x - ox + 6 + dx, y + oy + dy);
      c.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(36, 36);
  texture.anisotropy = 4;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Everything around the game that is only there to look nice: grass, boards, leaves and dandelions. */
export class Garden {
  readonly group = new Group();
  private readonly flowers = new InstancedMesh(dandelionGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: 2, emissive: '#ffffff', emissiveIntensity: 0.12 }), FLOWERS);
  private readonly leaves = new InstancedMesh(leafGeometry(), new MeshStandardMaterial({ roughness: 0.8, side: 2 }), LEAVES);
  private readonly ground: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly pictureBoard: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly boxBoard: Mesh<BufferGeometry, MeshStandardMaterial>;

  constructor(wood: WoodStyle) {
    const ground = this.ground = new Mesh(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
    ground.position.y = GROUND;
    const plank = new BoxGeometry(1, -GROUND, 1).translate(0, GROUND / 2, 0);
    const material = woodMaterial(wood);
    this.pictureBoard = new Mesh(plank, material);
    this.boxBoard = new Mesh(plank, material);
    for (const mesh of [ground, this.pictureBoard, this.boxBoard, this.leaves]) mesh.receiveShadow = true;
    for (const mesh of [this.pictureBoard, this.boxBoard, this.leaves]) mesh.castShadow = true;
    this.flowers.frustumCulled = this.leaves.frustumCulled = false;
    this.group.add(ground, this.pictureBoard, this.boxBoard, this.leaves, this.flowers);
  }

  arrange(layout: Layout): void {
    this.pictureBoard.scale.set(BOARD + 0.3, 1, BOARD + 0.3);
    const first = layout.slot(0, 5);
    const last = layout.queue(4, 2);
    this.boxBoard.scale.set(last.x - first.x + 2.1, 1, last.z - first.z + 2);
    this.boxBoard.position.set((first.x + last.x) / 2, 0, (first.z + last.z) / 2);
    this.plant(layout);
  }

  setDark(dark: boolean): void {
    this.ground.material.color.set(dark ? '#4c5f6b' : '#ffffff');
    this.pictureBoard.material.color.set(dark ? '#6f6864' : '#ffffff');
    this.leaves.material.color.set(dark ? '#5d7078' : '#ffffff');
    this.flowers.material.color.set(dark ? '#7f8c9c' : '#ffffff');
  }

  dispose(): void {
    this.flowers.dispose();
    this.leaves.dispose();
  }

  /** Grows plants on the grass, clear of the boards and of the way the ants walk. */
  private plant(layout: Layout): void {
    const random = createRng(21);
    const area = layout.bounds.clone().expandByScalar(9);
    const isClear = (x: number, z: number, room: number): boolean => {
      for (const board of [this.pictureBoard, this.boxBoard]) {
        const { position: p, scale: s } = board;
        // Tall plants in front of a board would hide it, so they keep further away on that side.
        if (Math.abs(x - p.x) < s.x / 2 + room && z > p.z - s.z / 2 - room && z < p.z + s.z / 2 + room * 3) return false;
      }
      if (layout.landscape) return !((x > -1.4 && x < 6.8 && z > -4.6 && z < 7.6) || (x > 5 && x < 16.6 && z > -4.6 && z < 0));
      return !(Math.abs(x) < 5.2 && z > 4 && z < 8);
    };
    const spot = (room: number): Vector3 | null => {
      for (let i = 0; i < 40; i++) {
        const x = area.min.x + random() * (area.max.x - area.min.x);
        const z = area.min.z + random() * (area.max.z - area.min.z);
        if (isClear(x, z, room)) return new Vector3(x, GROUND, z);
      }
      return null;
    };
    const matrix = new Matrix4();
    const turn = new Quaternion();
    let flowers = 0;
    let leaves = 0;
    const greens = ['#6f9a45', '#5a8537', '#83ab57', '#4c7530'].map((c) => new Color(c));
    const addLeaves = (at: Vector3, count: number, size: number, rng: Rng): void => {
      const start = rng() * 7;
      for (let i = 0; i < count && leaves < LEAVES; i++) {
        const length = size * (0.75 + rng() * 0.5);
        turn.setFromAxisAngle(UP, start + (i / count) * Math.PI * 2 + rng() * 0.4);
        this.leaves.setMatrixAt(leaves, matrix.compose(at, turn, new Vector3(length, length, length)));
        this.leaves.setColorAt(leaves++, greens[Math.floor(rng() * greens.length)]!);
      }
    };
    while (flowers < FLOWERS) {
      const at = spot(0.55);
      if (!at) break;
      const height = 1.1 + random() * 1.1;
      turn.setFromAxisAngle(UP, random() * 7);
      this.flowers.setMatrixAt(flowers++, matrix.compose(at, turn, new Vector3(height, height, height)));
      if (flowers % 2) addLeaves(at, 5, 0.75, random);
    }
    while (leaves < LEAVES) {
      const at = spot(0.8);
      if (!at) break;
      addLeaves(at, 7, 0.95, random);
    }
    this.flowers.count = flowers;
    this.leaves.count = leaves;
    this.flowers.instanceMatrix.needsUpdate = this.leaves.instanceMatrix.needsUpdate = true;
    if (this.leaves.instanceColor) this.leaves.instanceColor.needsUpdate = true;
  }
}
