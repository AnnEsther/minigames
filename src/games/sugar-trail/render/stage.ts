import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer, type Material,
} from 'three';
import { TABLE_WOOD } from '../../../shared/wood';
import { gateIndex } from '../core/reach';
import { EMPTY, type AntTrip, type GameState, type Level } from '../core/types';
import { BOARD, createLayout, fitCamera, VISIBLE_BOXES, type Layout } from './layout';
import { antGeometry, antMaterial, BoxModel, crateParts, cubeGeometry, glyphMaterial, hillModel, relativeLuminance, sugarMaterial } from './models';
import { Garden } from './garden';

const MAX_ANTS = 80;
const RELEASE_GAP = 0.04;
const BITE_TIME = 0.1;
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
  trips: AntTrip[];
  cooldown: number;
}

interface Ant {
  trip: AntTrip;
  points: Vector3[];
  /** Distance along `points` at each point. */
  marks: number[];
  travelled: number;
  phase: 'out' | 'bite' | 'home';
  timer: number;
  sway: number;
}

export interface QueueRect { left: number; top: number; width: number; height: number }

export interface StageOptions {
  /** Show a symbol for each color. */
  symbols: boolean;
  /** Skip decorative movement. */
  calm: boolean;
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
    this.scene.background = new Color('#4f6f3c');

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

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
  }

  setOptions(options: StageOptions): void {
    this.options = options;
    this.glyphs.visible = options.symbols;
    for (const view of this.boxes.values()) view.model.setCount(view.inside, options.symbols);
    this.wake();
  }

  /** Jump straight to a state, dropping any animation. Used at the start and after undo. */
  sync(state: GameState): void {
    for (const view of this.boxes.values()) view.model.dispose();
    this.boxes.clear();
    this.ants = [];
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
    view.cooldown = 0.28;
    for (const trip of trips) this.boxes.get(trip.boxId)!.trips.push(trip);
    this.arrangeBoxes(false);
    this.wake();
  }

  setSlotCount(count: number): void {
    this.slotCount = count;
    while (this.slotPads.length < count) {
      const pad = new Mesh(this.crate.crate, new MeshStandardMaterial({ color: '#7d5a37', roughness: 1 }));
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
    if (this.ants.length) return true;
    for (const v of this.boxes.values()) if (v.trips.length) return true;
    return false;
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
    this.boxes.set(id, { id, model, place, slot, inside: count, trips: [], cooldown: 0, target: new Vector3() });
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

  private paddedPosition(p: number, sway: number): Vector3 {
    const { w, h } = this.level;
    const x = (p % (w + 2)) - 1;
    const y = Math.floor(p / (w + 2)) - 1;
    return new Vector3((x - (w - 1) / 2 + sway) * this.cell, 0, (y - (h - 1) / 2 + sway) * this.cell);
  }

  private pathIsClear(path: number[]): boolean {
    const { w, h } = this.level;
    return path.every((p) => {
      const x = (p % (w + 2)) - 1;
      const y = Math.floor(p / (w + 2)) - 1;
      return x < 0 || y < 0 || x >= w || y >= h || !this.present[y * w + x];
    });
  }

  private release(view: BoxView): void {
    const trip = view.trips.shift()!;
    const sway = (Math.random() - 0.5) * 0.4;
    const slot = view.model.group.position;
    const points = [slot.clone().setY(0), ...this.layout.approach(slot), ...trip.path.map((p) => this.paddedPosition(p, sway))];
    const marks = [0];
    for (let i = 1; i < points.length; i++) marks.push(marks[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
    this.ants.push({ trip, points, marks, travelled: 0, phase: 'out', timer: BITE_TIME, sway });
    view.inside--;
    view.model.setCount(view.inside, this.options.symbols);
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
    if (!this.options.calm) this.time.value += dt;
    const moving = this.moveBoxes(dt);
    this.releaseAnts(dt);
    this.moveAnts(dt);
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

  private releaseAnts(dt: number): void {
    for (const view of [...this.boxes.values()]) {
      if (view.place !== 'slot') continue;
      view.cooldown -= dt;
      while (view.cooldown <= 0 && view.trips.length && this.ants.length < MAX_ANTS && this.pathIsClear(view.trips[0]!.path)) {
        this.release(view);
        view.cooldown = Math.max(view.cooldown, -dt) + RELEASE_GAP;
      }
      if (view.inside === 0) {
        view.model.dispose();
        this.boxes.delete(view.id);
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  private moveAnts(dt: number): void {
    const step = 12 * dt;
    this.ants = this.ants.filter((ant) => {
      const end = ant.marks.at(-1)!;
      if (ant.phase === 'out') {
        ant.travelled = Math.min(end, ant.travelled + step);
        if (ant.travelled === end) ant.phase = 'bite';
      } else if (ant.phase === 'bite') {
        ant.timer -= dt;
        if (ant.timer <= 0) {
          ant.phase = 'home';
          this.present[ant.trip.cube] = false;
          this.placeCube(ant.trip.cube);
          this.events.bite();
          // Walk the same cleared path back, but finish in the anthill instead of the box.
          const gate = ant.trip.path.indexOf(gateIndex(this.level.w, this.level.h));
          const first = ant.points.length - ant.trip.path.length + gate;
          ant.points = [this.layout.hill.clone(), ...ant.points.slice(first)];
          ant.marks = [0];
          for (let i = 1; i < ant.points.length; i++) ant.marks.push(ant.marks[i - 1]! + ant.points[i]!.distanceTo(ant.points[i - 1]!));
          ant.travelled = ant.marks.at(-1)!;
        }
      } else {
        ant.travelled -= step;
        if (ant.travelled <= 0) return false;
      }
      return true;
    });
  }

  private drawAnts(): void {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const position = new Vector3();
    const ahead = new Vector3();
    const size = Math.max(0.42, this.cell * 0.95);
    const scale = new Vector3(size, size, size);
    const load = Math.min(this.cell, size) * 0.62;
    const cargoScale = new Vector3(load, load, load);
    let carried = 0;
    this.ants.forEach((ant, i) => {
      let s = 1;
      while (s < ant.marks.length - 1 && ant.marks[s]! < ant.travelled) s++;
      const a = ant.points[s - 1]!;
      const b = ant.points[s] ?? a;
      const span = (ant.marks[s] ?? 0) - ant.marks[s - 1]! || 1;
      position.lerpVectors(a, b, (ant.travelled - ant.marks[s - 1]!) / span);
      if (ant.phase === 'bite') ahead.copy(this.cubePosition(ant.trip.cube)).sub(position);
      else ahead.subVectors(b, a).multiplyScalar(ant.phase === 'home' ? -1 : 1);
      turn.setFromAxisAngle(UP, Math.atan2(ahead.x, ahead.z));
      this.antMesh.setMatrixAt(i, matrix.compose(position, turn, scale));
      this.antMesh.setColorAt(i, this.colors[ant.trip.color]!);
      if (ant.phase === 'home') {
        position.y = size * 0.45 + load * 0.4;
        this.cargo.setMatrixAt(carried, matrix.compose(position, turn, cargoScale));
        this.cargo.setColorAt(carried++, this.colors[ant.trip.color]!);
      }
    });
    this.antMesh.count = this.ants.length;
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
    this.hill.position.copy(this.layout.hill);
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
