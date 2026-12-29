import type { RigidBody, World } from '@dimforge/rapier3d-compat';
import { createRng } from '../../../shared/rng';
import type { Cut } from './cut';

type Rapier = typeof import('@dimforge/rapier3d-compat').default;

/** Thickness of a piece, in pieces. */
export const THICK = 0.14;
const STEP = 1 / 60;
/** Large piles take long to work out, so they fall a little slower instead of stuttering. */
const MANY = 400;

/** Position (y is up) and rotation of a piece in the pile. */
export interface Pose { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }

/** Loose pieces as solid things that fall, tumble and rest on each other. Lengths are in pieces. */
export class Pile {
  /** The pile stays on a square with this side. */
  readonly size: number;
  private readonly world: World;
  private readonly bodies = new Map<number, RigidBody>();
  private readonly random = createRng(Date.now());
  private left = 0;
  /** Seconds since anything moved noticeably. */
  private still = 0;

  constructor(private readonly rapier: Rapier, private readonly cut: Cut) {
    this.size = Math.sqrt(cut.count) * 0.8 + 2;
    const { size } = this;
    this.world = new rapier.World({ x: 0, y: -26, z: 0 });
    this.world.timestep = STEP;
    const wall = (x: number, y: number, z: number, hx: number, hy: number, hz: number): void => {
      this.world.createCollider(rapier.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.7));
    };
    const half = size / 2;
    wall(half, -1, half, size, 1, size);
    // Nothing may leave the table, so there are glass walls around the pile.
    wall(-1, 100, half, 1, 101, size);
    wall(size + 1, 100, half, 1, 101, size);
    wall(half, 100, -1, size, 101, 1);
    wall(half, 100, size + 1, size, 101, 1);
  }

  get pieces(): Iterable<number> {
    return this.bodies.keys();
  }

  get count(): number {
    return this.bodies.size;
  }

  has(piece: number): boolean {
    return this.bodies.has(piece);
  }

  /** Lets pieces fall in a heap from above. */
  pour(pieces: readonly number[]): void {
    const { random, size } = this;
    const perLayer = Math.max(3, size * size * 0.16);
    // The sum of random numbers gathers around the middle, which makes a heap instead of a carpet.
    const across = (): number => size * (0.16 + 0.68 * ((random() + random()) / 2));
    pieces.forEach((piece, i) => {
      const [a, b, c] = [random(), random() * Math.PI * 2, random() * Math.PI * 2];
      this.add(piece, {
        x: across(), y: 3 + (i / perLayer) * 1.1, z: across(),
        qx: Math.sqrt(1 - a) * Math.sin(b), qy: Math.sqrt(1 - a) * Math.cos(b), qz: Math.sqrt(a) * Math.sin(c), qw: Math.sqrt(a) * Math.cos(c),
      });
    });
  }

  add(piece: number, pose: Pose): void {
    const { rapier, world, size } = this;
    const inside = (v: number): number => Math.max(0.8, Math.min(size - 0.8, v));
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
      .setTranslation(inside(pose.x), pose.y, inside(pose.z)).setRotation({ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw })
      .setLinearDamping(0.25).setAngularDamping(0.8));
    const part = (hx: number, hz: number, x: number, z: number): void => {
      world.createCollider(rapier.ColliderDesc.cuboid(hx, THICK / 2, hz).setTranslation(x, 0, z).setFriction(0.55).setRestitution(0.05), body);
    };
    part(0.48, 0.48, 0, 0);
    const { top, right, bottom, left } = this.cut.sides(piece);
    if (top > 0) part(0.11, 0.12, 0, -0.6);
    if (bottom > 0) part(0.11, 0.12, 0, 0.6);
    if (left > 0) part(0.12, 0.11, -0.6, 0);
    if (right > 0) part(0.12, 0.11, 0.6, 0);
    this.bodies.set(piece, body);
    this.still = 0;
  }

  /** Lifts a piece out. Whatever lay on it falls. */
  remove(piece: number): void {
    const body = this.bodies.get(piece);
    if (!body) return;
    const at = body.translation();
    this.bodies.delete(piece);
    this.world.removeRigidBody(body);
    for (const other of this.bodies.values()) {
      const o = other.translation();
      if (Math.hypot(o.x - at.x, o.z - at.z) < 2) other.wakeUp();
    }
    this.still = 0;
  }

  /** Throws the pile about, to bring up what was buried. */
  stir(): void {
    const { random, size } = this;
    for (const body of this.bodies.values()) {
      const { x, z } = body.translation();
      const mass = body.mass();
      body.applyImpulse({ x: ((size / 2 - x) * 0.7 + (random() - 0.5) * 5) * mass, y: (7 + random() * 6) * mass, z: ((size / 2 - z) * 0.7 + (random() - 0.5) * 5) * mass }, true);
      body.setAngvel({ x: (random() - 0.5) * 22, y: (random() - 0.5) * 12, z: (random() - 0.5) * 22 }, true);
    }
    this.still = 0;
  }

  /** Advances the movement. Returns whether anything is still moving. */
  step(dt: number): boolean {
    if (this.still > 0.5) return false;
    this.left = Math.min(this.left + dt, STEP * (this.count > MANY ? 1 : 3));
    while (this.left >= STEP) {
      this.left -= STEP;
      this.world.step();
      let fastest = 0;
      for (const body of this.bodies.values()) {
        if (body.isSleeping()) continue;
        const v = body.linvel(), w = body.angvel();
        fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z), Math.hypot(w.x, w.y, w.z) * 0.4);
      }
      // Pieces under pressure tremble without going anywhere.
      this.still = fastest > 0.12 ? 0 : this.still + STEP;
    }
    return this.still <= 0.5;
  }

  /** Runs until everything rests, for at most `seconds`. */
  settle(seconds: number): void {
    for (let t = 0; t < seconds && this.step(STEP); t += STEP);
  }

  isResting(piece: number): boolean {
    return this.bodies.get(piece)!.isSleeping();
  }

  pose(piece: number): Pose {
    const body = this.bodies.get(piece)!;
    const p = body.translation(), q = body.rotation();
    return { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
  }

  dispose(): void {
    this.bodies.clear();
    this.world.free();
  }
}
