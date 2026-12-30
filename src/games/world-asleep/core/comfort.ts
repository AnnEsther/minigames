import type { Storage } from '../../../shared/storage';

export interface Comfort {
  /** 0.25 to 1. */
  brightness: number;
  nature: number;
  music: number;
  voice: number;
  noise: 'none' | 'pink' | 'brown';
  /** Whether a voice says the words. */
  spoken: boolean;
  /** Minutes without a touch until the sound fades away, or 0 to keep it. */
  quietAfter: number;
  /** Keep the black screen from locking, for phones that cut the sound when they lock. */
  awake: boolean;
}

export const COMFORT: Comfort = { brightness: 1, nature: 0.7, music: 0.5, voice: 0.6, noise: 'none', spoken: false, quietAfter: 20, awake: false };

export const loadComfort = async (storage: Storage): Promise<Comfort> => ({ ...COMFORT, ...(await storage.get<Partial<Comfort>>('comfort')) });
export const saveComfort = (storage: Storage, comfort: Comfort): Promise<void> => storage.set('comfort', comfort);
