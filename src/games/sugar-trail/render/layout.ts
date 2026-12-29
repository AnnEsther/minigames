import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { QUEUE_COUNT } from '../core/types';

/** World sizes. The board (picture plus walking border) always fills a square of this size. */
export const BOARD = 10;
export const COLUMN = 2;
const ROW = 1.55;
export const VISIBLE_BOXES = 3;

export interface Layout {
  landscape: boolean;
  hill: Vector3;
  slot(index: number, count: number): Vector3;
  queue(queue: number, row: number): Vector3;
  /** Floor points an ant passes between its slot and the board gate, avoiding the picture. */
  approach(slot: Vector3): Vector3[];
  bounds: Box3;
}

export function createLayout(landscape: boolean): Layout {
  const centerX = landscape ? 11.4 : 0;
  const slotZ = landscape ? -2.4 : 7.9;
  const queueZ = slotZ + 2.1;
  const hill = new Vector3(0, 0, BOARD / 2 + 0.55);
  const lastZ = queueZ + (VISIBLE_BOXES - 1) * ROW + 0.8;
  return {
    landscape,
    hill,
    slot: (i, count) => {
      // Extra slots squeeze in rather than widening the tray.
      const step = Math.min(COLUMN, (COLUMN * QUEUE_COUNT) / count);
      return new Vector3(centerX + (i - (count - 1) / 2) * step, 0, slotZ);
    },
    queue: (q, row) => new Vector3(centerX + (q - (QUEUE_COUNT - 1) / 2) * COLUMN, 0, queueZ + row * ROW),
    approach: (slot) => (landscape ? [new Vector3(5.9, 0, slot.z - 0.2), new Vector3(5.9, 0, hill.z)] : []),
    bounds: new Box3(
      new Vector3(-BOARD / 2, 0, -BOARD / 2),
      landscape ? new Vector3(centerX + BOARD / 2, 0.8, 6.4) : new Vector3(BOARD / 2, 0.8, lastZ),
    ),
  };
}

/** Pull the camera back until everything fits below the top bar, then centre it. */
export function fitCamera(camera: PerspectiveCamera, layout: Layout, width: number, height: number, topBar: number): void {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const { min, max } = layout.bounds;
  const corners = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
  const target = layout.bounds.getCenter(new Vector3());
  const direction = new Vector3(0, 1, 0.55).normalize();
  const top = 1 - (2 * topBar) / height;
  const bottom = -0.97;
  let distance = 30;
  const point = new Vector3();
  for (let i = 0; i < 24; i++) {
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let x = 0, low = Infinity, high = -Infinity;
    for (const c of corners) {
      point.copy(c).project(camera);
      x = Math.max(x, Math.abs(point.x));
      low = Math.min(low, point.y);
      high = Math.max(high, point.y);
    }
    const scale = Math.max(x / 0.97, (high - low) / (top - bottom));
    const halfHeight = distance * Math.tan((camera.fov * Math.PI) / 360);
    // Moving the target up the screen by one half-height moves it back along the floor.
    target.z -= ((high + low - top - bottom) / 2) * halfHeight * 1.1;
    distance *= 1 + (scale - 1) * 0.8;
  }
}
