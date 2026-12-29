import { element } from '../shared/dom';
import { settings } from '../shared/settings';
import { installWood } from '../shared/wood';

/** Height, start delay and duration of each drifting dandelion seed. */
const SEEDS = [[18, 0, 27], [34, -9, 33], [52, -20, 24], [66, -14, 38], [78, -27, 30]];

/** Puts the leaves, dandelions and drifting seeds behind the menus. */
export function installMeadow(): void {
  installWood();
  const meadow = element('div', 'meadow');
  meadow.setAttribute('aria-hidden', 'true');
  meadow.append(element('div', 'meadow-flowers'));
  for (const [top, delay, duration] of SEEDS) {
    const seed = element('i', 'seed');
    Object.assign(seed.style, { top: `${top}%`, animationDelay: `${delay}s`, animationDuration: `${duration}s` });
    meadow.append(seed);
  }
  document.body.prepend(meadow);
  const setCalm = (): void => { document.documentElement.classList.toggle('calm', settings.value.calm); };
  settings.onChange(setCalm);
  setCalm();
}
