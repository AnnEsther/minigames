import {
  AmbientLight, BatchedMesh, CanvasTexture, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, Matrix4, PCFShadowMap,
  PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, Scene, Sphere, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Intersection, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRng } from '../../../shared/rng';
import { drawWood, TABLE_WOOD } from '../../../shared/wood';
import type { Cut, Point } from '../core/cut';
import { THICK, type Pose } from '../core/pile';
import { pieceGeometry, pieceTexture } from './shapes';

const UP = new Vector3(0, 1, 0);
const FLAT = new Quaternion();
const ONE = new Vector3(1, 1, 1);
/** Free table around and between the mat and the pile, in pieces. */
const GAP = 0.7;
/** Width of a piece on the screen at the closest zoom, in pixels. */
const CLOSEST = 150;

export interface TableSize { matWidth: number; matHeight: number; pile: number }

/**
 * Draws the table with the mat, the pile and every piece. It knows nothing about the rules or about falling:
 * each piece is told where to go and glides there.
 */
export class Table {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 1, 1000);
  private readonly sun = new DirectionalLight('#fff1da', 2.5);
  private readonly pieces: BatchedMesh;
  private readonly textures: Texture[] = [];
  private readonly mat: Mesh;
  private readonly cut: Cut;
  private readonly resizer: ResizeObserver;
  private readonly at: Vector3[] = [];
  private readonly turn: Quaternion[] = [];
  private readonly goalAt: Vector3[] = [];
  private readonly goalTurn: Quaternion[] = [];
  private readonly gliding = new Set<number>();
  private readonly flashes = new Map<number, number>();
  /** Where the mat's and the pile's top left corners are on the table. */
  private readonly matAt = new Vector3();
  private readonly pileAt = new Vector3();
  private readonly middle = new Vector2();
  private readonly center = new Vector2();
  private zoom = 1;
  private fit = 50;
  private frame = 0;
  private last = 0;
  private paused = false;
  /** What the pieces lie on. */
  private readonly under: MeshStandardMaterial[];
  private standsOut: ((piece: number) => boolean) | null = null;

  constructor(
    private readonly area: HTMLElement, picture: HTMLCanvasElement, cut: Cut, private readonly size: TableSize,
    private readonly calm: () => boolean,
    /** Called before each frame. Returns whether another one is needed. */
    private readonly onFrame: (dt: number) => boolean, private readonly onLayout: () => void,
  ) {
    this.cut = cut;
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    area.prepend(this.renderer.domElement);

    const wood = new CanvasTexture(drawWood(1024, TABLE_WOOD));
    wood.wrapS = wood.wrapT = RepeatWrapping;
    wood.repeat.set(14, 14);
    const print = pieceTexture(picture, cut);
    this.textures.push(wood, print);
    for (const t of this.textures) {
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
    }
    const top = new Mesh(new PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: wood, roughness: 0.85 }));
    top.receiveShadow = true;
    this.mat = this.matModel();
    this.under = [top, this.mat, this.mat.children[0] as Mesh].map((m) => m.material as MeshStandardMaterial);

    const shapes = Array.from({ length: cut.count }, (_, i) => pieceGeometry(cut, i));
    const corners = shapes.reduce((sum, g) => sum + g.getAttribute('position').count, 0);
    this.pieces = new BatchedMesh(cut.count, corners, 0, new MeshStandardMaterial({ map: print, roughness: 0.55 }));
    this.pieces.castShadow = this.pieces.receiveShadow = true;
    this.pieces.frustumCulled = false;
    this.pieces.sortObjects = false;
    // Otherwise the area searched for touches is measured once, around the pile, and pieces moved out of it can't be picked up.
    this.pieces.boundingSphere = new Sphere(new Vector3(), Infinity);
    shapes.forEach((shape, i) => {
      this.pieces.addInstance(this.pieces.addGeometry(shape));
      shape.dispose();
      this.pieces.setColorAt(i, new Color(1, 1, 1));
      this.at.push(new Vector3(0, 200, 0));
      this.turn.push(new Quaternion());
      this.goalAt.push(new Vector3());
      this.goalTurn.push(new Quaternion());
    });

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(top, this.mat, this.pieces, this.sun, this.sun.target, new AmbientLight('#ffffff', 0.75), new HemisphereLight('#fffaf0', '#a98a63', 0.9));
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(area);
  }

  setDark(dark: boolean): void {
    this.under[0]!.color.set(dark ? '#5f5752' : '#ffffff');
    this.under[1]!.color.set(dark ? '#20291f' : '#415541');
    this.under[2]!.color.set(dark ? '#75807c' : '#ffffff');
    this.wake();
  }

  // Where things are

  /** Position on the mat, in pieces from its top left corner. */
  matPoint(x: number, y: number): Point {
    const p = this.ground(x, y);
    return { x: p.x - this.matAt.x, y: p.z - this.matAt.z };
  }

  /** Position in the pile, in pieces from the top left corner of its place. */
  pilePoint(x: number, y: number): Point {
    const p = this.ground(x, y);
    return { x: p.x - this.pileAt.x, y: p.z - this.pileAt.z };
  }

  /** The piece on top at a point on the screen, or -1. Looks around a little, as fingers are not precise. */
  pieceAt(x: number, y: number, reach: number, counts: (piece: number) => boolean = () => true): number {
    const ray = new Raycaster();
    const r = this.area.getBoundingClientRect();
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ray.setFromCamera(new Vector2(((x + dx * reach - r.left) / r.width) * 2 - 1, 1 - ((y + dy * reach - r.top) / r.height) * 2), this.camera);
      const hits: Intersection[] = [];
      this.pieces.raycast(ray, hits);
      hits.sort((a, b) => a.distance - b.distance);
      const hit = hits.find((h) => counts(h.batchId!));
      if (hit) return hit.batchId!;
    }
    return -1;
  }

  /** Width of a piece on the screen, in pixels. */
  get pieceSize(): number {
    const a = new Vector3(this.center.x, 0, this.center.y).project(this.camera);
    const b = new Vector3(this.center.x + 1, 0, this.center.y).project(this.camera);
    return ((b.x - a.x) / 2) * this.area.clientWidth;
  }

  // Moving pieces

  /** Glides a piece to a place on the mat, lying flat with the picture up. */
  placeOnMat(piece: number, x: number, y: number, height: number, now = false): void {
    this.goalAt[piece]!.set(this.matAt.x + x, height + THICK / 2 + 0.05, this.matAt.z + y);
    this.goalTurn[piece]!.copy(FLAT);
    if (this.reveal(piece) || now) this.snap(piece);
    else this.gliding.add(piece);
    this.wake();
  }

  /** Shows a piece exactly where it is in the pile. */
  placeInPile(piece: number, p: Pose): void {
    this.reveal(piece);
    this.gliding.delete(piece);
    this.goalAt[piece]!.set(this.pileAt.x + p.x, p.y, this.pileAt.z + p.z);
    this.goalTurn[piece]!.set(p.qx, p.qy, p.qz, p.qw);
    this.snap(piece);
  }

  /** Takes a piece off the table. It shows again as soon as it is given a place. */
  hide(piece: number): void {
    if (!this.pieces.getVisibleAt(piece)) return;
    this.gliding.delete(piece);
    this.pieces.setVisibleAt(piece, false);
    this.wake();
  }

  /** Returns whether the piece was hidden. */
  private reveal(piece: number): boolean {
    if (this.pieces.getVisibleAt(piece)) return false;
    this.pieces.setVisibleAt(piece, true);
    return true;
  }

  /** Where a piece is now, as seen from the pile. */
  poseInPile(piece: number): Pose {
    const p = this.at[piece]!, q = this.turn[piece]!;
    return { x: p.x - this.pileAt.x, y: p.y, z: p.z - this.pileAt.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
  }

  flash(pieces: Iterable<number>): void {
    for (const piece of pieces) this.flashes.set(piece, 1);
    this.wake();
  }

  /** Darkens every piece that doesn't stand out, or none. */
  markOnly(standsOut: ((piece: number) => boolean) | null): void {
    this.standsOut = standsOut;
    this.at.forEach((_, i) => this.paint(i));
    this.wake();
  }

  // Changing the view

  get zoomed(): boolean {
    return this.zoom > 1.02;
  }

  /** Magnify around a point on the screen, keeping that point still. */
  zoomBy(factor: number, x: number, y: number): void {
    const before = this.ground(x, y);
    this.zoom = Math.max(1, Math.min(Math.max(1, (this.zoom * CLOSEST) / this.pieceSize), this.zoom * factor));
    this.placeCamera();
    const after = this.ground(x, y);
    this.panTo(this.center.x + before.x - after.x, this.center.y + before.z - after.z);
  }

  panBy(fromX: number, fromY: number, toX: number, toY: number): void {
    const a = this.ground(fromX, fromY), b = this.ground(toX, toY);
    this.panTo(this.center.x + a.x - b.x, this.center.y + a.z - b.z);
  }

  zoomOut(): void {
    this.zoom = 1;
    this.panTo(this.middle.x, this.middle.y);
  }

  wake(): void {
    if (this.frame || this.paused) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.paused = true;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  resume(): void {
    this.paused = false;
    this.wake();
  }

  dispose(): void {
    this.pause();
    this.resizer.disconnect();
    this.pieces.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      o.material.dispose();
    });
    this.textures.forEach((t) => t.dispose());
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // Everything below is drawing

  private readonly tick = (now: number): void => {
    this.frame = 0;
    if (!this.area.clientWidth) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const more = this.onFrame(dt);
    const share = this.calm() ? 1 : 1 - Math.exp(-22 * dt);
    for (const piece of this.gliding) {
      const at = this.at[piece]!, turn = this.turn[piece]!, goal = this.goalAt[piece]!, goalTurn = this.goalTurn[piece]!;
      at.lerp(goal, share);
      turn.slerp(goalTurn, share);
      if (at.distanceToSquared(goal) < 1e-5 && turn.angleTo(goalTurn) < 0.01) this.snap(piece);
      else this.show(piece);
    }
    for (const [piece, left] of this.flashes) {
      if (left - dt * 1.6 > 0) this.flashes.set(piece, left - dt * 1.6);
      else this.flashes.delete(piece);
      this.paint(piece);
    }
    this.renderer.render(this.scene, this.camera);
    if (more || this.gliding.size || this.flashes.size) this.frame ||= requestAnimationFrame(this.tick);
  };

  private snap(piece: number): void {
    this.at[piece]!.copy(this.goalAt[piece]!);
    this.turn[piece]!.copy(this.goalTurn[piece]!);
    this.gliding.delete(piece);
    this.show(piece);
  }

  private show(piece: number): void {
    this.pieces.setMatrixAt(piece, new Matrix4().compose(this.at[piece]!, this.turn[piece]!, ONE));
  }

  private paint(piece: number): void {
    const light = (this.standsOut && !this.standsOut(piece) ? 0.28 : 1) + (this.flashes.get(piece) ?? 0) * 0.9;
    this.pieces.setColorAt(piece, new Color(light, light, light));
  }

  /** The point on the table under a point on the screen. */
  private ground(x: number, y: number): Vector3 {
    const r = this.area.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray.ray.intersectPlane(new Plane(UP, -0.2), new Vector3()) ?? new Vector3();
  }

  private panTo(x: number, y: number): void {
    const room = 1 - 1 / this.zoom;
    const { width, height } = this.extent;
    this.center.set(
      Math.max(this.middle.x - (width / 2) * room, Math.min(this.middle.x + (width / 2) * room, x)),
      Math.max(this.middle.y - (height / 2) * room, Math.min(this.middle.y + (height / 2) * room, y)),
    );
    this.placeCamera();
    this.wake();
  }

  private extent = { width: 1, height: 1 };

  private placeCamera(): void {
    const distance = this.fit / this.zoom;
    // Seen slightly from the front, so the pile has depth but the mat is hardly distorted.
    this.camera.position.set(this.center.x, distance, this.center.y + distance * 0.26);
    this.camera.lookAt(this.center.x, 0, this.center.y);
    this.camera.near = distance * 0.2;
    this.camera.far = distance * 2.5;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private resize(): void {
    const width = this.area.clientWidth, height = this.area.clientHeight;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    const { matWidth: w, matHeight: h, pile } = this.size;
    // Put the pile below or beside the mat, whichever makes the pieces larger.
    const below = { width: Math.max(w, pile) + GAP * 2, height: h + pile + GAP * 3 };
    const beside = { width: w + pile + GAP * 3, height: Math.max(h, pile) + GAP * 2 };
    const scale = (e: { width: number; height: number }): number => Math.min(width / e.width, height / e.height);
    const stacked = scale(below) >= scale(beside);
    const height0 = this.renderedHeight, distance = this.fit / this.zoom, wasZoomed = this.zoomed;
    const seen = { x: this.center.x - this.matAt.x, y: this.center.y - this.matAt.z };
    this.extent = stacked ? below : beside;
    this.matAt.set(stacked ? -w / 2 : -this.extent.width / 2 + GAP, 0, stacked ? -this.extent.height / 2 + GAP : -h / 2);
    this.pileAt.set(stacked ? -pile / 2 : this.extent.width / 2 - GAP - pile, 0, stacked ? this.extent.height / 2 - GAP - pile : -pile / 2);
    this.mat.position.set(this.matAt.x + w / 2, 0, this.matAt.z + h / 2);

    this.zoom = 1;
    this.center.copy(this.middle);
    this.fit = this.fitDistance();
    this.renderedHeight = height;
    // Opening a drawer changes the size too, and must not lose the place someone zoomed in on.
    if (wasZoomed && height0) {
      this.zoom = Math.max(1, this.fit / ((distance * height) / height0));
      this.panTo(this.matAt.x + seen.x, this.matAt.z + seen.y);
    } else this.placeCamera();
    const reach = Math.hypot(this.extent.width, this.extent.height) / 2 + 1;
    const lens = this.sun.shadow.camera;
    lens.left = lens.bottom = -reach;
    lens.right = lens.top = reach;
    lens.near = 1;
    lens.far = reach * 5;
    lens.updateProjectionMatrix();
    this.sun.position.set(-reach * 0.7, reach * 2.2, -reach * 0.75);
    this.onLayout();
    // Changing the size empties the canvas, so fill it before it is seen.
    this.renderer.render(this.scene, this.camera);
    this.wake();
  }
  private renderedHeight = 0;

  /** The nearest the camera can be with everything in view. */
  private fitDistance(): number {
    const { width, height } = this.extent;
    let low = 1, high = 2000;
    for (let i = 0; i < 30; i++) {
      this.fit = (low + high) / 2;
      this.placeCamera();
      const seen = [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([x, z]) => {
        const p = new Vector3((x! * width) / 2, 0, (z! * height) / 2).project(this.camera);
        return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
      });
      if (seen) high = this.fit;
      else low = this.fit;
    }
    return high;
  }

  /** A felt mat with stitching along its edge and a frame where the picture belongs. */
  private matModel(): Mesh {
    const { matWidth: w, matHeight: h } = this.size;
    const unit = 1400 / Math.max(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * unit);
    canvas.height = Math.round(h * unit);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#50684f';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const random = createRng(4);
    for (let i = 0; i < 26000; i++) {
      c.strokeStyle = random() < 0.5 ? '#ffffff12' : '#0000001a';
      const x = random() * canvas.width, y = random() * canvas.height, a = random() * 7;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
      c.stroke();
    }
    c.strokeStyle = '#efe6cfb0';
    c.lineWidth = 4;
    c.setLineDash([16, 11]);
    c.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
    const { cols, rows } = this.cut;
    const frame = [((w - cols) / 2) * unit, ((h - rows) / 2) * unit, cols * unit, rows * unit] as const;
    c.fillStyle = '#1c281c3d';
    c.fillRect(...frame);
    c.setLineDash([]);
    c.strokeStyle = '#f7efd9';
    c.lineWidth = Math.max(3, unit * 0.06);
    c.strokeRect(...frame);
    const felt = new CanvasTexture(canvas);
    this.textures.push(felt);
    felt.colorSpace = SRGBColorSpace;
    felt.anisotropy = 8;
    const side = new MeshStandardMaterial({ color: '#415541', roughness: 1 });
    const mat = new Mesh(new RoundedBoxGeometry(w, 0.1, h, 2, 0.04), side);
    const cover = new Mesh(new PlaneGeometry(w - 0.06, h - 0.06).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: felt, roughness: 1 }));
    cover.position.y = 0.052;
    cover.receiveShadow = true;
    const shade = new Mesh(new PlaneGeometry(w + 0.16, h + 0.16).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#1c0f05', transparent: true, opacity: 0.3 }));
    shade.position.set(0.05, 0.004, 0.06);
    mat.add(cover, shade);
    return mat;
  }
}
