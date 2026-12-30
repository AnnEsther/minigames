import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer, type Material,
} from 'three';
import { TABLE_WOOD } from '../../../shared/wood';
import { MarchPlanner, nextCrew } from '../core/march';
import { lapCells } from '../core/reach';
import { EMPTY, type AntTrip, type GameState, type Level } from '../core/types';
import { BOARD, createLayout, fitCamera, VISIBLE_BOXES, type Layout } from './layout';
import { antGeometry, antMaterial, BoxModel, crateParts, cubeGeometry, glyphMaterial, hillModel, relativeLuminance, sugarMaterial } from './models';
import { Garden } from './garden';

const MAX_ANTS = 260;
/** Walking speed, in world units a second. */
const SPEED = 12;
/** Seconds a box takes to land in its slot before its ants set off. */
const LANDING = 0.28;
/** Ticks an ant takes to swing a cube onto its back. */
const LIFT = 1.5;
/** Ant length in cells. */
const ANT_SIZE = 1.05;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);

interface BoxView {
  id: number;
  model: BoxModel;
  target: Vector3;
  place: 'queue' | 'slot';
  slot: number;
  /** Ants still visibly inside. */
  inside: number;
  /** Clock time from which its ants may leave. */
  ready: number;
}

interface Ant {
  trip: AntTrip;
  points: Vector3[];
  /** Clock time at each point. */
  times: number[];
  takeAt: number;
  phase: 'boxed' | 'out' | 'home';
}

/** The empty places for boxes, by day and by night. */
const PAD = '#7d5a37', PAD_NIGHT = '#4a3726';

export interface QueueRect { left: number; top: number; width: number; height: number }

export interface StageOptions {
  /** Show a symbol for each color. */
  symbols: boolean;
  /** Skip decorative movement. */
  calm: boolean;
  /** Show the garden at night. */
  dark: boolean;
}

export interface StageEvents {
  /** An ant took a cube. */
  bite(): void;
  /** Something visible finished: a slot emptied or all ants are home. */
  progress(): void;
  layout(rects: QueueRect[]): void;
}

/** Draws the game and plays ant trips back. It never decides rules; it only shows what core/ returned. */
export class Stage {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 0.5, 120);
  private readonly sun = new DirectionalLight('#fff3dc', 2.6);
  private readonly crate = crateParts();
  private readonly time = { value: 0 };
  private readonly cubes: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly antMesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly cargo: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly glyphs: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly hill = hillModel();
  private readonly garden = new Garden(TABLE_WOOD);
  private readonly slotPads: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  private readonly cell: number;
  private readonly colors: Color[];
  private readonly resizer: ResizeObserver;
  private layout: Layout = createLayout(false);
  private boxes = new Map<number, BoxView>();
  private ants: Ant[] = [];
  private present: boolean[] = [];
  /** Trips not yet given a walk, in the order the ants line up. */
  private waiting: AntTrip[] = [];
  private planner!: MarchPlanner;
  /** Time in ticks: the time an ant needs to walk one cell. */
  private clock = 0;
  private lastStart = 0;
  private queues: number[][] = [];
  private slotCount = 0;
  private frame = 0;
  private last = 0;
  private paused = false;

  constructor(private readonly host: HTMLElement, private readonly level: Level, private options: StageOptions, private readonly events: StageEvents) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    host.prepend(this.renderer.domElement);

    this.cell = BOARD / (Math.max(level.w, level.h) + 2);
    this.colors = level.palette.map((c) => new Color(c));

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.garden.group, this.hill, this.sun, this.sun.target, new AmbientLight('#ffffff', 0.7), new HemisphereLight('#ffffff', '#b9c795', 1.1));

    const count = level.cells.length;
    this.cubes = new InstancedMesh(cubeGeometry(), sugarMaterial(), count);
    this.cubes.castShadow = this.cubes.receiveShadow = true;
    level.cells.forEach((c, i) => this.cubes.setColorAt(i, this.colors[c] ?? this.colors[0]!));
    this.antMesh = new InstancedMesh(antGeometry(), antMaterial(this.time), MAX_ANTS);
    this.cargo = new InstancedMesh(this.cubes.geometry, this.cubes.material, MAX_ANTS);
    const glyphShape = new PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2).translate(0, 0.42, 0);
    glyphShape.setAttribute('glyph', new InstancedBufferAttribute(Float32Array.from(level.cells, (c) => Math.max(0, c)), 1));
    this.glyphs = new InstancedMesh(glyphShape, glyphMaterial(), count);
    this.glyphs.visible = options.symbols;
    const ink = level.palette.map((c) => new Color(relativeLuminance(c) > 0.3 ? '#2b1c12' : '#ffffff'));
    level.cells.forEach((c, i) => this.glyphs.setColorAt(i, ink[c] ?? ink[0]!));
    for (const mesh of [this.cubes, this.glyphs, this.antMesh, this.cargo]) {
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }

    this.setDark(options.dark);
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
  }

  setOptions(options: StageOptions): void {
    this.options = options;
    this.glyphs.visible = options.symbols;
    this.setDark(options.dark);
    for (const view of this.boxes.values()) view.model.setCount(view.inside, options.symbols);
    this.wake();
  }

  /** Only the surroundings darken; the cubes, ants and lids keep the colors the game is about. */
  private setDark(dark: boolean): void {
    this.scene.background = new Color(dark ? '#17211a' : '#4f6f3c');
    this.garden.setDark(dark);
    for (const pad of this.slotPads) pad.material.color.set(dark ? PAD_NIGHT : PAD);
    this.crate.wood.color.set(dark ? '#a39a98' : '#ffffff');
  }

  /** Jump straight to a state, dropping any animation. Used at the start and after undo. */
  sync(state: GameState): void {
    for (const view of this.boxes.values()) view.model.dispose();
    this.boxes.clear();
    this.ants = [];
    this.waiting = [];
    this.clock = this.lastStart = 0;
    this.planner = new MarchPlanner(this.level.w, this.level.h, state.cells);
    this.present = state.cells.map((c) => c !== EMPTY);
    this.present.forEach((_, i) => this.placeCube(i));
    this.queues = state.queues.map((q) => q.map((b) => b.id));
    for (const box of state.queues.flat()) this.addBox(box.id, box.color, box.ants, 'queue', -1);
    state.slots.forEach((s, i) => s && this.addBox(s.id, s.color, s.waiting, 'slot', i));
    this.setSlotCount(state.slots.length);
    this.arrangeBoxes(true);
    this.wake();
  }

  /** Move a queue's front box to a slot and queue up the trips this move caused. */
  play(queue: number, slot: number, trips: AntTrip[]): void {
    const view = this.boxes.get(this.queues[queue]!.shift()!)!;
    view.place = 'slot';
    view.slot = slot;
    view.ready = this.clock + (LANDING * SPEED) / this.cell;
    this.waiting.push(...trips);
    this.arrangeBoxes(false);
    this.wake();
  }

  setSlotCount(count: number): void {
    this.slotCount = count;
    while (this.slotPads.length < count) {
      const pad = new Mesh(this.crate.crate, new MeshStandardMaterial({ color: this.options.dark ? PAD_NIGHT : PAD, roughness: 1 }));
      pad.receiveShadow = true;
      this.slotPads.push(pad);
      this.scene.add(pad);
    }
    this.slotPads.forEach((pad, i) => {
      pad.visible = i < count;
      pad.position.copy(this.layout.slot(i, count));
      const squeeze = Math.min(1, 5 / count);
      pad.scale.set(1.08 * squeeze, 0.05, 1.12);
    });
    this.arrangeBoxes(false);
    this.wake();
  }

  isSlotFree(slot: number): boolean {
    for (const v of this.boxes.values()) if (v.place === 'slot' && v.slot === slot) return false;
    return true;
  }

  get busy(): boolean {
    return this.ants.length > 0 || this.waiting.length > 0;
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
    for (const view of this.boxes.values()) view.model.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BufferGeometry).dispose();
      const material = o.material as Material & Partial<Pick<MeshStandardMaterial, 'bumpMap' | 'map'>>;
      material.bumpMap?.dispose();
      material.map?.dispose();
      material.dispose();
    });
    for (const mesh of [this.cubes, this.glyphs, this.antMesh, this.cargo]) mesh.dispose();
    this.garden.dispose();
    this.crate.wood.map!.dispose();
    this.crate.wood.dispose();
    this.crate.lid.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    // Browsers allow only a few live 3D contexts, and each level makes one.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private addBox(id: number, color: number, count: number, place: BoxView['place'], slot: number): void {
    const model = new BoxModel(this.crate, this.level.palette[color]!, color);
    model.setCount(count, this.options.symbols);
    this.scene.add(model.group);
    this.boxes.set(id, { id, model, place, slot, inside: count, ready: 0, target: new Vector3() });
  }

  private arrangeBoxes(jump: boolean): void {
    this.queues.forEach((ids, q) => ids.forEach((id, row) => {
      const view = this.boxes.get(id)!;
      view.target.copy(this.layout.queue(q, Math.min(row, VISIBLE_BOXES)));
      view.model.group.visible = row < VISIBLE_BOXES;
      view.model.group.scale.setScalar(row === 0 ? 1 : 0.86);
    }));
    for (const view of this.boxes.values()) {
      if (view.place === 'slot') {
        view.target.copy(this.layout.slot(view.slot, this.slotCount));
        view.model.group.visible = true;
        view.model.group.scale.setScalar(Math.min(1, 5 / this.slotCount));
      }
      if (jump) view.model.group.position.copy(view.target);
    }
  }

  private cubePosition(index: number, out = new Vector3()): Vector3 {
    const { w, h } = this.level;
    return out.set(((index % w) - (w - 1) / 2) * this.cell, 0.4 * this.cell, (Math.floor(index / w) - (h - 1) / 2) * this.cell);
  }

  private placeCube(index: number): void {
    const m = this.present[index]
      ? new Matrix4().compose(this.cubePosition(index), new Quaternion(), new Vector3(this.cell, this.cell, this.cell))
      : HIDDEN;
    this.cubes.setMatrixAt(index, m);
    this.glyphs.setMatrixAt(index, m);
    this.cubes.instanceMatrix.needsUpdate = this.glyphs.instanceMatrix.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private paddedPosition(p: number): Vector3 {
    const { w, h } = this.level;
    const x = (p % (w + 2)) - 1;
    const y = Math.floor(p / (w + 2)) - 1;
    return new Vector3((x - (w - 1) / 2) * this.cell, 0, (y - (h - 1) / 2) * this.cell);
  }

  /** Clock times for walking along `points` at the usual speed, arriving at the last one at `end`. */
  private timesUntil(points: Vector3[], end: number): number[] {
    const times = [end];
    for (let i = points.length - 1; i > 0; i--) times.unshift(times[0]! - points[i]!.distanceTo(points[i - 1]!) / this.cell);
    return times;
  }

  /** Give the next ant its whole walk: slot, once around the border with a step in to its cube, anthill. */
  private lineUp(): void {
    const crew = nextCrew(this.waiting);
    const view = this.boxes.get(crew[0]!.boxId)!;
    const lap = lapCells(this.level.w, this.level.h);
    const first = this.paddedPosition(lap[0]!);
    const way = [...this.layout.approach(view.target, first), first];
    const walk = -this.timesUntil(way, 0)[0]!;
    const march = this.planner.plan(crew.map((t) => t.cube), Math.ceil(Math.max(this.clock, view.ready) + walk));
    const trip = crew[march.index]!;
    this.waiting.splice(this.waiting.indexOf(trip), 1);
    this.lastStart = march.start;
    const inside = march.cells.map((p) => this.paddedPosition(p));
    const end = march.start + march.cells.length - 1;
    const last = inside.at(-1)!;
    // Straight off the board first: turning at once would brush the ant behind.
    const off = last.clone().setZ(last.z + this.cell * 1.4);
    const hill = this.layout.hill(last);
    this.ants.push({
      trip,
      points: [...way.slice(0, -1), ...inside, off, hill],
      times: [...this.timesUntil(way, march.start).slice(0, -1), ...inside.map((_, i) => march.start + i), end + 1.4, end + 1.4 + off.distanceTo(hill) / this.cell],
      takeAt: march.start + march.take,
      phase: 'boxed',
    });
  }

  private wake(): void {
    if (this.frame || this.paused) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.clock += (dt * SPEED) / this.cell;
    if (!this.options.calm) this.time.value += dt;
    const moving = this.moveBoxes(dt);
    this.sendAnts();
    this.moveAnts();
    this.drawAnts();
    this.renderer.render(this.scene, this.camera);
    if (moving || this.busy) this.frame = requestAnimationFrame(this.tick);
    this.events.progress();
  };

  private moveBoxes(dt: number): boolean {
    let moving = false;
    for (const view of this.boxes.values()) {
      const position = view.model.group.position;
      const flat = Math.hypot(position.x - view.target.x, position.z - view.target.z);
      if (flat < 0.01 || this.options.calm) {
        if (flat) this.renderer.shadowMap.needsUpdate = true;
        position.copy(view.target);
        continue;
      }
      moving = true;
      position.lerp(view.target, 1 - Math.exp(-14 * dt));
      // A small hop on the way to the slot.
      position.y = view.place === 'slot' ? Math.min(0.9, flat * 0.5) : 0;
    }
    if (moving) this.renderer.shadowMap.needsUpdate = true;
    return moving;
  }

  /**
   * Walks are booked further ahead than the longest way from a slot to the picture, or the line would
   * have holes. A few are booked per frame, which is always faster than the ants leave.
   */
  private sendAnts(): void {
    const ahead = 45 / this.cell;
    const began = performance.now();
    for (let i = 0; i < 2 || performance.now() - began < 4; i++) {
      if (!this.waiting.length || this.ants.length >= MAX_ANTS || this.lastStart > this.clock + ahead) return;
      this.lineUp();
    }
  }

  private moveAnts(): void {
    this.ants = this.ants.filter((ant) => {
      if (ant.phase === 'boxed' && this.clock >= ant.times[0]!) {
        ant.phase = 'out';
        this.leaveBox(this.boxes.get(ant.trip.boxId)!);
      }
      if (ant.phase === 'out' && this.clock >= ant.takeAt) {
        ant.phase = 'home';
        this.present[ant.trip.cube] = false;
        this.placeCube(ant.trip.cube);
        this.events.bite();
      }
      return this.clock < ant.times.at(-1)!;
    });
  }

  private leaveBox(view: BoxView): void {
    view.inside--;
    view.model.setCount(view.inside, this.options.symbols);
    if (view.inside > 0) return;
    view.model.dispose();
    this.boxes.delete(view.id);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private positionAt(ant: Ant, time: number, out: Vector3): Vector3 {
    const { points, times } = ant;
    let i = 1;
    while (i < times.length - 1 && times[i]! < time) i++;
    const share = (time - times[i - 1]!) / (times[i]! - times[i - 1]! || 1);
    return out.lerpVectors(points[i - 1]!, points[i]!, Math.min(1, Math.max(0, share)));
  }

  private drawAnts(): void {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const position = new Vector3();
    const ahead = new Vector3();
    const behind = new Vector3();
    const load = new Vector3();
    // Ants walk two cells apart and pass each other one cell apart, so this size never touches.
    const size = this.cell * ANT_SIZE;
    const scale = new Vector3(size, size, size);
    const cargoScale = new Vector3();
    let shown = 0;
    let carried = 0;
    for (const ant of this.ants) {
      if (ant.phase === 'boxed') continue;
      this.positionAt(ant, this.clock, position);
      // Looking a little ahead and behind rounds off the turns.
      this.positionAt(ant, this.clock + 0.3, ahead).sub(this.positionAt(ant, this.clock - 0.3, behind));
      if (ahead.lengthSq() < 1e-6) this.positionAt(ant, this.clock + 0.9, ahead).sub(position);
      turn.setFromAxisAngle(UP, Math.atan2(ahead.x, ahead.z));
      this.antMesh.setMatrixAt(shown, matrix.compose(position, turn, scale));
      this.antMesh.setColorAt(shown++, this.colors[ant.trip.color]!);
      if (ant.phase === 'home') {
        const lift = Math.min(1, (this.clock - ant.takeAt) / LIFT);
        const width = this.cell * (1 - 0.45 * lift);
        position.y = size * 0.42 + width * 0.4;
        this.cubePosition(ant.trip.cube, load).lerp(position, lift);
        load.y += Math.sin(lift * Math.PI) * this.cell * 0.8;
        this.cargo.setMatrixAt(carried, matrix.compose(load, turn, cargoScale.setScalar(width)));
        this.cargo.setColorAt(carried++, this.colors[ant.trip.color]!);
      }
    }
    this.antMesh.count = shown;
    this.cargo.count = carried;
    for (const mesh of [this.antMesh, this.cargo]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private resize(): void {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setSize(width, height);
    this.layout = createLayout(width > height);
    this.hill.position.copy(this.layout.hill(this.paddedPosition(lapCells(this.level.w, this.level.h).at(-1)!)));
    this.garden.arrange(this.layout);
    fitCamera(this.camera, this.layout, width, height, 72);
    this.fitSun();
    this.setSlotCount(this.slotCount);
    this.arrangeBoxes(true);
    this.events.layout(this.queueRects(width, height));
    this.wake();
  }

  private fitSun(): void {
    const center = this.layout.bounds.getCenter(new Vector3());
    const reach = this.layout.bounds.getSize(new Vector3()).length() / 2 + 0.5;
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).add(new Vector3(-7, 18, -5));
    const lens = this.sun.shadow.camera;
    lens.left = lens.bottom = -reach;
    lens.right = lens.top = reach;
    lens.near = 1;
    lens.far = 45;
    lens.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Screen areas of the five queues, so real HTML buttons can sit on top of them. */
  private queueRects(width: number, height: number): QueueRect[] {
    return Array.from({ length: 5 }, (_, q) => {
      const front = this.layout.queue(q, 0);
      const back = this.layout.queue(q, VISIBLE_BOXES - 1);
      const xs: number[] = [];
      const ys: number[] = [];
      for (const x of [-0.95, 0.95]) {
        for (const z of [front.z - 0.75, back.z + 0.75]) {
          for (const y of [0, 0.8]) {
            const p = new Vector3(front.x + x, y, z).project(this.camera);
            xs.push(((p.x + 1) / 2) * width);
            ys.push(((1 - p.y) / 2) * height);
          }
        }
      }
      const left = Math.min(...xs), top = Math.min(...ys);
      return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
    });
  }
}
