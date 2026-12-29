export const EMPTY = -1;
export const QUEUE_COUNT = 5;
export const SLOT_COUNT = 5;

/** A picture: palette indexes row by row, or EMPTY where there is no cube. */
export interface Picture {
  id: string;
  name: string;
  w: number;
  h: number;
  palette: string[];
  cells: number[];
}

export interface Box {
  id: number;
  color: number;
  ants: number;
}

export interface Level extends Picture {
  /** Front box first. */
  queues: Box[][];
  slots: number;
  /** One winning sequence of queue indexes. */
  solution: number[];
}

/** A dispatched box whose remaining ants are still waiting for reachable sugar. */
export interface ActiveBox {
  id: number;
  color: number;
  waiting: number;
  /** Dispatch order; the oldest box is served first. */
  seq: number;
}

export type Status = 'playing' | 'won' | 'lost';

/** Treated as immutable: every move returns a new state, so undo just keeps old ones. */
export interface GameState {
  w: number;
  h: number;
  cells: number[];
  queues: Box[][];
  slots: (ActiveBox | null)[];
  seq: number;
  status: Status;
}

/** One ant's trip. */
export interface AntTrip {
  boxId: number;
  color: number;
  /** Cube index in `cells`. */
  cube: number;
  /** How deep the cube sat when the move was made; 1 is the outline. */
  depth: number;
}
