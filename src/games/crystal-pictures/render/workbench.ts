import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry, PointLight, Quaternion, Raycaster, RepeatWrapping, RingGeometry, Scene,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Material, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRng } from '../../../shared/rng';
import { DARK_WOOD, drawWood, TABLE_WOOD } from '../../../shared/wood';
import type { Kit } from '../core/kit';
import { lampAt } from '../gif/lamp';
import { GROOVES, GROOVE_STEP, TRAY_HEIGHT, TRAY_WIDTH, type Tray } from '../core/tray';
import type { Pull } from '../core/tilt';
import { filmMesh, GEM_RADIUS, gemGeometry, gemMaterial, KEY_HEIGHT, lampRoom, MARGIN, printPicture } from './materials';

const UP = new Vector3(0, 1, 0);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const MAX_LOOSE = 90;
/** Pictures with more spots than this draw simpler gems, to stay quick on phones. */
const MANY = 6000;
/** Room to the right of the tray for the block of wax. */
const WAX_SPACE = 3.4;
const WAX_X = TRAY_WIDTH / 2 + 2.1;
/** At full zoom about this many spots fit across the picture's longer side. */
const CLOSEST = 12;

const MOST_GLINTS = 150;
/** Paper left around the picture in the moving picture, in spots. */
const EDGE = 0.6;

export interface Point { x: number; y: number }

/** What the hand is holding, in screen pixels. */
export interface Hand {
  x: number;
  y: number;
  visible: boolean;
  tool: 'pen' | 'tweezers';
  /** Tips on the pen. The pointer is at the middle one. */
  tips: number;
  /** Whether the tips are in a column instead of a row. */
  upright: boolean;
  gems: number;
  color: string;
  /** 0 to 1: wax left on the tip. */
  wax: number;
}

interface Move { began: number; length: number; run(share: number): void; done?(): void }

/**
 * Draws the craft table: the picture, the tray and the hand holding the pen, each with its own camera
 * so the picture can be magnified while the tray stays put. It knows nothing about right and wrong.
 */
export class Workbench {
  private readonly renderer: WebGLRenderer;
  private readonly boardScene = new Scene();
  private readonly trayScene = new Scene();
  private readonly handScene = new Scene();
  private readonly boardCamera = new PerspectiveCamera(26, 1, 1, 600);
  private readonly trayCamera = new PerspectiveCamera(22, 1, 1, 200);
  private readonly handCamera = new OrthographicCamera(0, 1, 1, 0, -600, 600);
  private readonly room: Texture;
  private readonly textures: Texture[] = [];
  private readonly gemShape = gemGeometry();
  private readonly gemPaint = gemMaterial();
  private readonly gems: InstancedMesh;
  private readonly shades: InstancedMesh;
  private readonly glow: InstancedMesh;
  private readonly loose: InstancedMesh;
  private readonly looseShades: InstancedMesh;
  private readonly held: InstancedMesh;
  /** See-through gems where the held ones would go. */
  private readonly ghosts: InstancedMesh;
  private readonly ghostPaint: MeshStandardMaterial;
  /** Surfaces that are dimmed in the dark, with their colors by day and by night. */
  private readonly dimmed: [MeshStandardMaterial, string, string][] = [];
  private readonly suns: DirectionalLight[] = [];
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly peel = { value: 0 };
  private readonly film: Mesh;
  private readonly paper: Mesh<PlaneGeometry, MeshStandardMaterial | MeshBasicMaterial>;
  private filmPaper: MeshBasicMaterial | null = null;
  private readonly pen = new Group();
  private readonly tweezers = new Group();
  private readonly waxTips: Mesh[] = [];
  private readonly tips: Group[] = [];
  private readonly palette: Color[];
  private readonly resizer: ResizeObserver;
  private readonly center = new Vector2();
  private leaning: Pull = { x: 0, y: 0 };
  private zoom = 1;
  private fit = 50;
  private frame = 0;
  private last = 0;
  private paused = false;
  private busyUntil = 0;
  private moves: Move[] = [];
  private light = new Vector2();
  private lightGoal = new Vector2();
  private boardRect = new DOMRect();
  private trayRect = new DOMRect();
  private pressed = 0;
  private handScale = 20;

  hand: Hand = { x: 0, y: 0, visible: false, tool: 'pen', tips: 1, upright: false, gems: 0, color: '#fff', wax: 1 };
  looseColor = '#fff';

  constructor(
    private readonly host: HTMLElement, private readonly boardArea: HTMLElement, private readonly trayArea: HTMLElement,
    private readonly kit: Kit, private readonly tray: Tray, private readonly calm: () => boolean, filmOn: boolean,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(true);
    host.prepend(this.renderer.domElement);
    this.room = lampRoom(this.renderer);
    // Only shiny things reflect the lamps; paper and wood would just look overexposed.
    this.gemPaint.envMap = this.room;
    this.ghostPaint = this.gemPaint.clone();
    this.ghostPaint.transparent = true;
    this.ghostPaint.opacity = 0.72;
    const { picture } = kit;
    this.palette = picture.colors.map((c) => new Color(c.hex));

    for (const scene of [this.boardScene, this.trayScene, this.handScene]) {
      const sun = new DirectionalLight('#fff4e0', 1.7);
      this.suns.push(sun);
      scene.add(sun, new AmbientLight('#ffffff', 1.55));
    }

    const table = this.woodTexture(TABLE_WOOD, 1024, 3);
    const top = (): Mesh => new Mesh(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: table, roughness: 0.85 }));
    const boardTable = top();
    boardTable.position.y = -0.6;
    const trayTable = top();
    trayTable.position.y = -0.5;
    for (const t of [boardTable, trayTable]) this.dimmed.push([t.material as MeshStandardMaterial, '#ffffff', '#5f5752']);

    // The picture: printed canvas on a stiff card.
    const wide = picture.w + MARGIN * 2, tall = picture.h + MARGIN + KEY_HEIGHT;
    const print = printPicture(picture);
    this.textures.push(print);
    const card = new Mesh(new BoxGeometry(wide, 0.5, tall), new MeshStandardMaterial({ color: '#efe9da', roughness: 0.9 }));
    card.position.set(0, -0.27, (KEY_HEIGHT - MARGIN) / 2);
    const paper = this.paper = new Mesh(new PlaneGeometry(wide, tall).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: print, roughness: 0.45 }));
    paper.position.z = card.position.z;
    this.dimmed.push([card.material, '#efe9da', '#8d877b'], [paper.material as MeshStandardMaterial, '#ffffff', '#a09b92']);
    const shadow = new Mesh(new PlaneGeometry(wide + 0.5, tall + 0.5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#1c0f05', transparent: true, opacity: 0.35 }));
    shadow.position.set(0.35, -0.58, card.position.z + 0.45);
    this.film = filmMesh(wide, tall, this.peel);
    this.film.position.set(0, 0.06, card.position.z);
    this.film.visible = filmOn;

    const count = picture.cells.length;
    this.gems = new InstancedMesh(count > MANY ? gemGeometry(false) : this.gemShape, this.gemPaint, count);
    const shadeShape = new CircleGeometry(GEM_RADIUS * 1.06, 18).rotateX(-Math.PI / 2);
    const shadePaint = new MeshBasicMaterial({ color: '#1a0f08', transparent: true, opacity: 0.34, depthWrite: false });
    this.shades = new InstancedMesh(shadeShape, shadePaint, count);
    this.glow = new InstancedMesh(new RingGeometry(0.4, 0.56, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#0a7d3b', transparent: true, depthTest: false }), count);
    this.glow.visible = false;
    this.glow.renderOrder = 3;
    this.ring = new Mesh(new RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2b1c12', depthTest: false, transparent: true }));
    this.ring.visible = false;
    this.ring.renderOrder = 4;
    this.ghosts = new InstancedMesh(this.gemShape, this.ghostPaint, 3);
    this.ghosts.count = 0;
    this.boardScene.add(boardTable, shadow, card, paper, this.shades, this.gems, this.ghosts, this.film, this.glow, this.ring);

    this.loose = new InstancedMesh(this.gemShape, this.gemPaint, MAX_LOOSE);
    this.loose.instanceMatrix.setUsage(DynamicDrawUsage);
    this.looseShades = new InstancedMesh(shadeShape, shadePaint, MAX_LOOSE);
    this.trayScene.add(trayTable, this.trayModel(), this.waxModel(), this.looseShades, this.loose);

    this.held = new InstancedMesh(this.gemShape, this.gemPaint, 3);
    this.buildPen();
    this.buildTweezers();
    this.handScene.add(this.held, this.pen, this.tweezers);
    for (const mesh of [this.gems, this.shades, this.glow, this.loose, this.looseShades, this.held, this.ghosts]) mesh.frustumCulled = false;

    this.gems.count = this.shades.count = count;
    picture.cells.forEach((_, i) => this.showGem(i));
    // The first upload sends everything anyway.
    for (const { instanceMatrix } of [this.gems, this.shades]) instanceMatrix.clearUpdateRanges();
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resizer.observe(boardArea);
    this.resizer.observe(trayArea);
  }

  setDark(dark: boolean): void {
    for (const [paint, day, night] of this.dimmed) paint.color.set(dark ? night : day);
    this.wake();
  }

  // Where things are

  zoneAt(x: number, y: number): 'board' | 'tray' | null {
    const inside = (r: DOMRect): boolean => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    return inside(this.boardRect) ? 'board' : inside(this.trayRect) ? 'tray' : null;
  }

  /** Position on the picture, in spots from its top left corner. */
  boardPoint(x: number, y: number): Point {
    const p = this.project(x, y, this.boardRect, this.boardCamera);
    return { x: p.x + this.kit.picture.w / 2, y: p.z + this.kit.picture.h / 2 };
  }

  /** Position in the tray, in gem widths from its top left corner. */
  trayPoint(x: number, y: number): Point {
    const p = this.project(x, y, this.trayRect, this.trayCamera);
    return { x: p.x + TRAY_WIDTH / 2, y: p.z + TRAY_HEIGHT / 2 };
  }

  isOverWax(p: Point): boolean {
    return Math.abs(p.x - TRAY_WIDTH / 2 - WAX_X) < 1.5 && Math.abs(p.y - TRAY_HEIGHT / 2) < 1.8;
  }

  // Changing the view

  private get closest(): number {
    return Math.max(6, Math.max(this.kit.picture.w, this.kit.picture.h) / CLOSEST);
  }

  get zoomed(): boolean {
    return this.zoom > 1.02;
  }

  /** Magnify around a point on the screen, keeping that point still. */
  zoomBy(factor: number, x: number, y: number): void {
    const before = this.boardPoint(x, y);
    this.zoom = Math.max(1, Math.min(this.closest, this.zoom * factor));
    this.placeBoardCamera();
    const after = this.boardPoint(x, y);
    this.panTo(this.center.x + before.x - after.x, this.center.y + before.y - after.y);
  }

  panBy(fromX: number, fromY: number, toX: number, toY: number): void {
    const a = this.boardPoint(fromX, fromY), b = this.boardPoint(toX, toY);
    this.panTo(this.center.x + a.x - b.x, this.center.y + a.y - b.y);
  }

  zoomOut(): void {
    const from = this.zoom, start = this.center.clone();
    this.animate(450, (t) => {
      const ease = 1 - (1 - t) ** 3;
      this.zoom = from + (1 - from) * ease;
      this.center.copy(start).multiplyScalar(1 - ease);
      this.placeBoardCamera();
    });
  }

  tiltLight(x: number, y: number): void {
    this.lightGoal.set(Math.max(-1.5, Math.min(1.5, x)), Math.max(-1.5, Math.min(1.5, y)));
    this.wake(500);
  }

  // Showing what happened

  showGem(spot: number): void {
    const gem = this.kit.gems[spot];
    if (gem) this.gems.setColorAt(spot, this.palette[gem.color]!);
    else if (!this.gems.instanceColor) this.gems.setColorAt(spot, this.palette[0]!);
    this.setGem(spot, 0);
    if (this.gems.instanceColor) this.gems.instanceColor.needsUpdate = true;
    this.wake();
  }

  /** The pen presses a gem into the glue. */
  pressGem(spots: readonly number[]): void {
    for (const s of spots) this.showGem(s);
    if (this.calm()) return;
    this.animate(130, (t) => {
      for (const s of spots) this.setGem(s, (1 - t) * 0.7);
      this.pressed = Math.sin(t * Math.PI);
    });
  }

  dab(): void {
    this.animate(140, (t) => (this.pressed = Math.sin(t * Math.PI)));
  }

  /** Previews gems on `spots`. With none, `blocked` marks a spot that is already taken; -1 marks nothing. */
  aim(spots: readonly number[], blocked = -1): void {
    this.ghosts.count = spots.length;
    const color = new Color(this.hand.color);
    spots.forEach((s, i) => {
      this.ghosts.setMatrixAt(i, new Matrix4().setPosition(this.spotPosition(s).setY(0.18)));
      this.ghosts.setColorAt(i, color);
    });
    this.ghosts.instanceMatrix.needsUpdate = true;
    if (this.ghosts.instanceColor) this.ghosts.instanceColor.needsUpdate = true;
    this.ring.visible = !spots.length && blocked >= 0;
    if (this.ring.visible) {
      this.ring.position.copy(this.spotPosition(blocked)).setY(0.3);
      this.ring.material.color.set('#b3261e');
    }
    this.wake();
  }

  /** Width of one spot on the screen, in pixels. */
  get spotSize(): number {
    return this.pixelsPerSpot();
  }

  /** Leans the whole table: gems in the tray slide and the light moves across everything. */
  lean(pull: Pull, tray: Pull): void {
    const was = this.leaning;
    // Hands are never perfectly still; ignoring the tremble lets the screen rest.
    if (Math.hypot(pull.x - was.x, pull.y - was.y, (tray.x - this.tray.pull.x) / 2, (tray.y - this.tray.pull.y) / 2) < 0.02) return;
    this.leaning = pull;
    this.tray.pull = tray;
    // Most people hold a phone tipped back a little, so that counts as level.
    this.tiltLight(pull.x * 2, (pull.y - 0.5) * 2);
  }

  /** Circles spots for a moment. */
  highlight(spots: readonly number[], color: string): void {
    const paint = this.glow.material as MeshBasicMaterial;
    paint.color.set(color);
    this.glow.count = spots.length;
    const m = new Matrix4();
    spots.forEach((s, i) => this.glow.setMatrixAt(i, m.setPosition(this.spotPosition(s).setY(0.32))));
    this.glow.instanceMatrix.needsUpdate = true;
    this.glow.visible = true;
    this.moves = this.moves.filter((v) => v.run !== this.fadeGlow);
    this.animate(2600, this.fadeGlow, () => (this.glow.visible = false));
  }

  peelFilm(done: () => void): void {
    this.animate(this.calm() ? 1 : 1300, (t) => (this.peel.value = t * t * (3 - 2 * t)), () => {
      this.film.visible = false;
      done();
    });
  }

  /** Sweep the light across the finished picture. */
  celebrate(): void {
    this.zoomOut();
    if (!this.calm()) this.animate(5200, (t) => this.lightGoal.set(Math.sin(t * 9) * 1.6, Math.cos(t * 7) * 1.2));
  }

  /** Size in pixels of the frames that `shimmerFrame` draws, as near to `longest` as this screen allows. */
  shimmerSize(longest: number): { width: number; height: number } {
    const { w, h } = this.kit.picture;
    const canvas = this.renderer.domElement;
    const unit = Math.min(longest / (Math.max(w, h) + EDGE * 2), canvas.width / (w + EDGE * 2), canvas.height / (h + EDGE * 2));
    return { width: Math.floor((w + EDGE * 2) * unit), height: Math.floor((h + EDGE * 2) * unit) };
  }

  /**
   * The picture from straight above, lit by one lamp after `share` (0 to 1) of its round. Returns its pixels, top row first.
   * It is drawn on the visible canvas, which then gets its usual view back before the browser shows it.
   */
  shimmerFrame({ width, height }: { width: number; height: number }, share: number): Uint8ClampedArray<ArrayBuffer> {
    const { w, h } = this.kit.picture;
    const across = w / 2 + EDGE, down = h / 2 + EDGE, size = Math.max(w, h);
    const lamp = lampAt(share);
    const camera = new OrthographicCamera(-across, across, down, -down, 1, 100);
    camera.position.y = 50;
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const [sun, room] = this.boardScene.children.filter((o) => o instanceof DirectionalLight || o instanceof AmbientLight) as [DirectionalLight, AmbientLight];
    const glow = new PointLight('#fff0d0', size * size * 1.5);
    glow.position.set(lamp.x * w * 0.5, size * 0.3, lamp.y * h * 0.5);
    const extras = [this.film, this.glow, this.ghosts, this.ring];
    const before = { sun: sun.intensity, room: room.intensity, seen: extras.map((o) => o.visible), turn: this.gemPaint.envMapRotation.clone(), paper: this.paper.material };
    sun.intensity = 0.2;
    room.intensity = 0.55;
    extras.forEach((o) => (o.visible = false));
    // A GIF has few colors. Evenly lit paper needs none of them for shading, which leaves them all to the gems.
    this.paper.material = this.filmPaper ??= new MeshBasicMaterial({ map: before.paper.map, color: '#d8d2ca' });
    this.gemPaint.envMapRotation.set(lamp.y * 1.1, 0, -lamp.x * 1.1);
    const glints = this.glintMesh(share, glow.position);
    this.boardScene.add(glow, glints);

    const ratio = this.renderer.getPixelRatio();
    this.renderer.setViewport(0, 0, width / ratio, height / ratio);
    this.renderer.setScissor(0, 0, width / ratio, height / ratio);
    this.renderer.clear();
    this.renderer.render(this.boardScene, camera);
    const upsideDown = new Uint8Array(width * height * 4);
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, upsideDown);

    this.boardScene.remove(glow, glints);
    glow.dispose();
    glints.geometry.dispose();
    glints.material.dispose();
    glints.dispose();
    sun.intensity = before.sun;
    room.intensity = before.room;
    extras.forEach((o, i) => (o.visible = before.seen[i]!));
    this.paper.material = before.paper;
    this.gemPaint.envMapRotation.copy(before.turn);
    this.draw();

    const pixels = new Uint8ClampedArray(upsideDown.length);
    for (let y = 0; y < height; y++) pixels.set(upsideDown.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
    return pixels;
  }

  /** Little stars that flash on gems near the lamp. Each gem flashes at its own moments, which repeat every round. */
  private glintMesh(share: number, lamp: Vector3): InstancedMesh<BufferGeometry, MeshBasicMaterial> {
    const { w, h } = this.kit.picture;
    const size = Math.max(w, h);
    const placed = this.kit.gems.flatMap((g, i) => (g ? [i] : []));
    const random = createRng(9);
    const count = Math.min(MOST_GLINTS, Math.ceil(placed.length / 3));
    const star = new BufferGeometry();
    const thin = 0.07;
    star.setAttribute('position', new BufferAttribute(new Float32Array([
      -1, 0, 0, 0, 0, thin, 0, 0, -thin, 1, 0, 0, 0, 0, -thin, 0, 0, thin,
      0, 0, -1, -thin, 0, 0, thin, 0, 0, 0, 0, 1, thin, 0, 0, -thin, 0, 0,
    ]), 3));
    const mesh = new InstancedMesh(star, new MeshBasicMaterial({ color: '#fffdf2', side: DoubleSide, depthTest: false }), count);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const at = this.spotPosition(placed[Math.floor(((i + random()) / count) * placed.length)]!);
      const near = Math.exp(-(((at.x - lamp.x) ** 2 + (at.z - lamp.z) ** 2) / (size * 0.5) ** 2));
      const flash = Math.max(0, Math.cos((share * 3 + random()) * Math.PI * 2)) ** 10;
      const reach = near * flash * Math.max(1.3, size / 18);
      mesh.setMatrixAt(i, reach < 0.25 ? HIDDEN : new Matrix4().makeScale(reach, 1, reach).setPosition(at.setY(1)));
    }
    return mesh;
  }

  wake(forMs = 0): void {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + forMs);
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
    for (const scene of [this.boardScene, this.trayScene, this.handScene]) {
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        (o.material as Material).dispose();
        if (o instanceof InstancedMesh) o.dispose();
      });
    }
    this.filmPaper?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.room.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // Everything below is drawing

  private readonly fadeGlow = (t: number): void => {
    (this.glow.material as MeshBasicMaterial).opacity = Math.min(1, (1 - t) * 3) * (this.calm() ? 1 : 0.65 + 0.35 * Math.cos(t * 28));
  };

  private animate(length: number, run: (share: number) => void, done?: () => void): void {
    this.moves.push({ began: performance.now(), length, run, ...(done && { done }) });
    this.wake();
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    // Nothing can be placed until the page has been measured; resize() starts drawing again.
    if (!this.boardRect.width) return;
    const dt = Math.min(0.033, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const running = this.moves;
    this.moves = [];
    for (const move of running) {
      const share = Math.min(1, Math.max(0, (now - move.began) / move.length));
      move.run(share);
      if (share < 1) this.moves.push(move);
      else move.done?.();
    }
    const sliding = this.tray.step(dt);
    this.drawTray();
    this.light.lerp(this.lightGoal, 1 - Math.exp(-7 * dt));
    // The lamps stay where they are while the table turns under them.
    this.gemPaint.envMapRotation.set(this.light.y * 0.7, 0, -this.light.x * 0.7);
    this.ghostPaint.envMapRotation.copy(this.gemPaint.envMapRotation);
    for (const sun of this.suns) sun.position.set(-5 - this.light.x * 9, 12, -6 - this.light.y * 9);
    const settling = this.drawHand(dt);
    this.draw();
    if (this.moves.length || sliding || settling || now < this.busyUntil) this.frame ||= requestAnimationFrame(this.tick);
  };

  private draw(): void {
    const height = this.host.clientHeight;
    const origin = this.host.getBoundingClientRect();
    const view = (r: DOMRect, scene: Scene, camera: PerspectiveCamera): void => {
      const x = r.left - origin.left, y = height - (r.bottom - origin.top);
      this.renderer.setViewport(x, y, r.width, r.height);
      this.renderer.setScissor(x, y, r.width, r.height);
      this.renderer.clear();
      this.renderer.render(scene, camera);
    };
    view(this.boardRect, this.boardScene, this.boardCamera);
    view(this.trayRect, this.trayScene, this.trayCamera);
    this.renderer.setViewport(0, 0, this.host.clientWidth, height);
    this.renderer.setScissor(0, 0, this.host.clientWidth, height);
    this.renderer.clearDepth();
    this.renderer.render(this.handScene, this.handCamera);
  }

  private spotPosition(spot: number): Vector3 {
    const { w, h } = this.kit.picture;
    return new Vector3((spot % w) + 0.5 - w / 2, 0, Math.floor(spot / w) + 0.5 - h / 2);
  }

  private setGem(spot: number, lift: number): void {
    const gem = this.kit.gems[spot];
    if (!gem) {
      this.gems.setMatrixAt(spot, HIDDEN);
      this.shades.setMatrixAt(spot, HIDDEN);
    } else {
      const at = this.spotPosition(spot);
      at.x += gem.dx;
      at.z += gem.dy;
      // Glue is never perfectly even, so every stone leans a little and catches the light differently.
      const lean = new Quaternion().setFromAxisAngle(new Vector3(Math.sin(gem.turn * 7), 0, Math.cos(gem.turn * 5)).normalize(), 0.09 * Math.sin(gem.turn * 11));
      const turn = new Quaternion().setFromAxisAngle(UP, gem.turn).premultiply(lean);
      const one = new Vector3(1, 1, 1);
      this.shades.setMatrixAt(spot, new Matrix4().makeTranslation(at.x + 0.05, 0.012, at.z + 0.07));
      this.gems.setMatrixAt(spot, new Matrix4().compose(at.setY(0.02 + lift), turn, one));
    }
    // Sending only what changed matters in pictures with thousands of gems.
    for (const { instanceMatrix } of [this.gems, this.shades]) {
      instanceMatrix.addUpdateRange(spot * 16, 16);
      instanceMatrix.needsUpdate = true;
    }
  }

  private drawTray(): void {
    const m = new Matrix4();
    const turn = new Quaternion();
    const flip = new Quaternion();
    const side = new Vector3(1, 0, 0);
    const one = new Vector3(1, 1, 1);
    const color = new Color(this.looseColor);
    const gems = this.tray.gems.slice(0, MAX_LOOSE);
    gems.forEach((g, i) => {
      const x = g.x - TRAY_WIDTH / 2, z = g.y - TRAY_HEIGHT / 2;
      // No two lie quite flat, so they don't all catch the light at once.
      flip.setFromAxisAngle(side, (1 - g.up) * Math.PI + 0.08 * Math.sin(g.id * 2.4));
      turn.setFromAxisAngle(UP, g.turn).premultiply(flip);
      const height = 0.04 + (1 - g.up) * 0.72 * GEM_RADIUS + Math.sin(g.up * Math.PI) * 0.4;
      this.loose.setMatrixAt(i, m.compose(new Vector3(x, height, z), turn, one));
      this.loose.setColorAt(i, color);
      this.looseShades.setMatrixAt(i, m.makeTranslation(x + 0.06, 0.03, z + 0.09));
    });
    this.loose.count = this.looseShades.count = gems.length;
    this.loose.instanceMatrix.needsUpdate = this.looseShades.instanceMatrix.needsUpdate = true;
    if (this.loose.instanceColor) this.loose.instanceColor.needsUpdate = true;
  }

  /** Returns whether the held gems are still changing size between tray and picture. */
  private drawHand(dt: number): boolean {
    const { hand } = this;
    const origin = this.host.getBoundingClientRect();
    const zone = this.zoneAt(hand.x, hand.y);
    const goal = zone === 'board' ? this.pixelsPerSpot() : this.trayRect.width / (TRAY_WIDTH + WAX_SPACE + 1.4);
    this.handScale += (goal - this.handScale) * (this.calm() ? 1 : 1 - Math.exp(-16 * dt));
    const x = hand.x - origin.left, y = this.host.clientHeight - (hand.y - origin.top);
    const lift = (1 - this.pressed) * 5;
    const facing = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    const m = new Matrix4();
    const size = this.handScale * (1 + lift * 0.02);
    for (let i = 0; i < 3; i++) {
      const shown = hand.visible && i < hand.gems && !this.ghosts.count;
      const [ax, ay] = this.tipOffset(i);
      this.held.setMatrixAt(i, shown ? m.compose(new Vector3(x + ax, y + ay + lift, 0), facing, new Vector3(size, size, size)) : HIDDEN);
      this.held.setColorAt(i, new Color(hand.color));
    }
    this.held.instanceMatrix.needsUpdate = true;
    if (this.held.instanceColor) this.held.instanceColor.needsUpdate = true;

    this.pen.visible = hand.visible && hand.tool === 'pen';
    this.tweezers.visible = hand.visible && hand.tool === 'tweezers';
    this.pen.position.set(x, y + lift, 30);
    this.tweezers.position.set(x, y + lift, 30);
    this.tips.forEach((tip, i) => {
      tip.visible = hand.tips === 1 ? i === 1 : true;
      const along = (i - 1) * this.handScale;
      tip.position.set(hand.upright ? 0 : along, hand.upright ? -along : 0, 0);
      const wax = this.waxTips[i]!;
      wax.scale.y = 0.3 + hand.wax;
      wax.visible = hand.wax > 0;
    });
    return Math.abs(goal - this.handScale) > 0.2;
  }

  /** Where a held gem sits relative to the pointer, in pixels, with y up. */
  private tipOffset(i: number): [number, number] {
    const along = (i - (this.hand.tips - 1) / 2) * this.handScale;
    return this.hand.upright ? [0, -along] : [along, 0];
  }

  private pixelsPerSpot(): number {
    const a = new Vector3(this.center.x, 0, this.center.y).project(this.boardCamera);
    const b = new Vector3(this.center.x + 1, 0, this.center.y).project(this.boardCamera);
    return ((b.x - a.x) / 2) * this.boardRect.width;
  }

  private project(x: number, y: number, r: DOMRect, camera: PerspectiveCamera): Vector3 {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
    return ray.ray.intersectPlane(new Plane(UP, 0), new Vector3()) ?? new Vector3();
  }

  private panTo(x: number, y: number): void {
    const { w, h } = this.kit.picture;
    const room = 1 - 1 / this.zoom;
    this.center.set(
      Math.max(-w / 2 * room, Math.min(w / 2 * room, x)),
      Math.max(-h / 2 * room, Math.min((h / 2 + KEY_HEIGHT) * room, y)),
    );
    this.placeBoardCamera();
    this.wake();
  }

  private placeBoardCamera(): void {
    const distance = this.fit / this.zoom;
    const z = this.center.y + ((KEY_HEIGHT - MARGIN) / 2) / this.zoom;
    this.boardCamera.position.set(this.center.x, distance, z + distance * 0.16);
    this.boardCamera.lookAt(this.center.x, 0, z);
    this.boardCamera.updateMatrixWorld();
  }

  private resize(): void {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setSize(width, height);
    this.boardRect = this.boardArea.getBoundingClientRect();
    this.trayRect = this.trayArea.getBoundingClientRect();
    this.handCamera.right = width;
    this.handCamera.top = height;
    this.handCamera.updateProjectionMatrix();

    const { w, h } = this.kit.picture;
    this.fit = this.fitCamera(this.boardCamera, this.boardRect, w + MARGIN * 2 + 0.6, h + MARGIN + KEY_HEIGHT + 0.6);
    this.placeBoardCamera();
    const distance = this.fitCamera(this.trayCamera, this.trayRect, TRAY_WIDTH + WAX_SPACE + 1.4, TRAY_HEIGHT + 1.6);
    this.trayCamera.position.set(WAX_SPACE / 2, distance, distance * 0.1);
    this.trayCamera.lookAt(WAX_SPACE / 2, 0, 0);
    this.trayCamera.updateMatrixWorld();
    this.wake();
  }

  private fitCamera(camera: PerspectiveCamera, r: DOMRect, width: number, height: number): number {
    camera.aspect = r.width / Math.max(1, r.height);
    camera.updateProjectionMatrix();
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    return Math.max(height / 2 / slope, width / 2 / slope / camera.aspect);
  }

  private woodTexture(style: typeof TABLE_WOOD, size: number, repeat: number): CanvasTexture {
    const texture = new CanvasTexture(drawWood(size, style));
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    this.textures.push(texture);
    return texture;
  }

  /** The grooved tray that lines the gems up. */
  private trayModel(): Group {
    const group = new Group();
    const plastic = new MeshStandardMaterial({ color: '#f7f4ec', roughness: 0.35 });
    const shade = new MeshStandardMaterial({ color: '#d9d3c4', roughness: 0.5 });
    this.dimmed.push([plastic, '#f7f4ec', '#77736c'], [shade, '#d9d3c4', '#5f5b54']);
    const floor = new Mesh(new BoxGeometry(TRAY_WIDTH + 0.4, 0.3, TRAY_HEIGHT + 0.4), plastic);
    floor.position.y = -0.15;
    group.add(floor);
    for (let i = 1; i < GROOVES; i++) {
      const ridge = new Mesh(new CylinderGeometry(0.09, 0.09, TRAY_WIDTH, 8).rotateZ(Math.PI / 2), shade);
      ridge.position.z = i * GROOVE_STEP - TRAY_HEIGHT / 2;
      group.add(ridge);
    }
    const wall = (width: number, depth: number, x: number, z: number): void => {
      const mesh = new Mesh(new RoundedBoxGeometry(width, 0.9, depth, 2, 0.12), plastic);
      mesh.position.set(x, 0.05, z);
      group.add(mesh);
    };
    wall(TRAY_WIDTH + 0.8, 0.4, 0, -TRAY_HEIGHT / 2 - 0.2);
    wall(TRAY_WIDTH + 0.8, 0.4, 0, TRAY_HEIGHT / 2 + 0.2);
    wall(0.4, TRAY_HEIGHT + 0.8, -TRAY_WIDTH / 2 - 0.2, 0);
    wall(0.4, TRAY_HEIGHT + 0.8, TRAY_WIDTH / 2 + 0.2, 0);
    return group;
  }

  private waxModel(): Group {
    const group = new Group();
    const dish = new Mesh(new RoundedBoxGeometry(2.6, 0.5, 3, 2, 0.2), new MeshStandardMaterial({ map: this.woodTexture(DARK_WOOD, 512, 1), roughness: 0.8 }));
    const wax = new Mesh(new RoundedBoxGeometry(2, 0.6, 2.4, 3, 0.25), new MeshStandardMaterial({ color: '#f58fb4', roughness: 0.55 }));
    wax.position.y = 0.25;
    group.add(dish, wax);
    const random = createRng(3);
    // Dents where the pen has been before.
    for (let i = 0; i < 6; i++) {
      const dent = new Mesh(new CircleGeometry(0.16, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#d9648f' }));
      dent.position.set((random() - 0.5) * 1.3, 0.556, (random() - 0.5) * 1.7);
      group.add(dent);
    }
    group.position.x = WAX_X;
    return group;
  }

  /** The pen points at the picture, with its body leaning towards the hand at the lower right. */
  private buildPen(): void {
    const lean = new Quaternion().setFromUnitVectors(UP, new Vector3(0.42, -0.62, 0.66).normalize());
    const add = (mesh: Mesh, along: number): void => {
      mesh.quaternion.copy(lean);
      mesh.position.copy(new Vector3(0, along, 0).applyQuaternion(lean));
      this.pen.add(mesh);
    };
    const metal = new MeshStandardMaterial({ color: '#d8dade', metalness: 0.9, roughness: 0.35, envMap: this.room, envMapIntensity: 0.7 });
    add(new Mesh(new CylinderGeometry(9, 6, 20, 20), metal), 34);
    add(new Mesh(new CylinderGeometry(11, 9, 210, 24), new MeshStandardMaterial({ color: '#7fae6a', roughness: 0.25, envMap: this.room, envMapIntensity: 0.25 })), 148);
    add(new Mesh(new CylinderGeometry(11.6, 11.6, 14, 24), metal), 260);
    const pink = new MeshStandardMaterial({ color: '#f48bb0', roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const tip = new Group();
      const tube = new Mesh(new CylinderGeometry(5, 4.4, 24, 14), metal);
      tube.quaternion.copy(lean);
      tube.position.copy(new Vector3(0, 13, 0).applyQuaternion(lean));
      const wax = new Mesh(new CylinderGeometry(4.6, 5.4, 5, 16), pink);
      wax.quaternion.copy(lean);
      this.waxTips.push(wax);
      tip.add(tube, wax);
      this.tips.push(tip);
      this.pen.add(tip);
    }
  }

  private buildTweezers(): void {
    const steel = new MeshStandardMaterial({ color: '#cfd4da', metalness: 0.95, roughness: 0.35, envMap: this.room, envMapIntensity: 0.7 });
    for (const side of [-1, 1]) {
      const arm = new Mesh(new BoxGeometry(6, 230, 3).translate(0, 115, 0), steel);
      arm.quaternion.setFromUnitVectors(UP, new Vector3(0.45 + side * 0.035, -0.66 + side * 0.02, 0.6).normalize());
      arm.position.x = side * 7;
      this.tweezers.add(arm);
    }
  }
}
