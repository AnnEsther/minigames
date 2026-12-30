import type { Rng } from '../../../shared/rng';

/** Ordinary, neutral things to picture, grouped only so that neighbours are never related. */
export const THINGS: Record<string, readonly string[]> = {
  fruit: ['pear', 'lemon', 'walnut', 'plum', 'pumpkin', 'cherry', 'loaf of bread', 'jar of honey'],
  outdoors: ['leaf', 'acorn', 'pine cone', 'pebble', 'mushroom', 'cloud', 'puddle', 'fern', 'haystack', 'stepping stone'],
  creature: ['feather', 'snail', 'seashell', 'moth', 'tortoise', 'duck', 'sheep', 'bird nest'],
  kitchen: ['teacup', 'spoon', 'jug', 'kettle', 'wooden bowl', 'tablecloth', 'cork', 'rolling pin'],
  clothing: ['umbrella', 'mitten', 'button', 'hat', 'woolen sock', 'scarf', 'raincoat', 'slipper'],
  craft: ['paintbrush', 'ball of yarn', 'thimble', 'ribbon', 'pencil', 'chalk', 'basket', 'patchwork quilt'],
  travel: ['wooden boat', 'suitcase', 'wheel', 'bridge', 'canoe', 'signpost', 'sledge', 'hot-air balloon'],
  house: ['key', 'bell', 'envelope', 'chair', 'lampshade', 'doormat', 'garden gate', 'rug', 'coat hook', 'watering can'],
  play: ['kite', 'marble', 'spinning top', 'drum', 'swing', 'paper star', 'wooden horse', 'bubble'],
};

/** Things with a painting. The rest are only ever spoken. */
export const PAINTED = [
  'pear', 'lemon', 'leaf', 'acorn', 'mushroom', 'cloud', 'feather', 'snail', 'seashell', 'teacup', 'spoon', 'jug', 'umbrella', 'mitten', 'button', 'hat',
  'ball of yarn', 'pencil', 'basket', 'wooden boat', 'wheel', 'key', 'bell', 'envelope', 'chair', 'kite', 'spinning top', 'paper star',
] as const;
export type Painted = (typeof PAINTED)[number];

const groupOf = new Map(Object.entries(THINGS).flatMap(([group, names]) => names.map((n) => [n, group] as const)));

/** Endless things in no order: none repeats until most others have been, and none is related to the two before it. */
export class Shuffle {
  private readonly recent: string[] = [];

  constructor(private readonly random: Rng) {}

  next(names: readonly string[]): string {
    const last = this.recent.slice(-2).map((n) => groupOf.get(n));
    const rested = this.recent.slice(-Math.floor(names.length * 0.6));
    const fresh = names.filter((n) => !rested.includes(n));
    const free = fresh.filter((n) => !last.includes(groupOf.get(n)));
    const from = free.length ? free : fresh;
    const name = from[Math.floor(this.random() * from.length)]!;
    this.recent.push(name);
    if (this.recent.length > 200) this.recent.splice(0, 100);
    return name;
  }
}

export const withArticle = (name: string): string => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
