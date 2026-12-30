import { button, element } from '../../shared/dom';
import type { Comfort } from './core/comfort';
import type { Place } from './core/words';

export interface SheetActions {
  change(comfort: Comfort): void;
  /** Whether sound is on, or null before anything plays. */
  sound: boolean | null;
  setSound(on: boolean): void;
  speaks: boolean;
  /** Missing at the door, where there is nowhere to go yet. */
  go?(place: Place): void;
  rest?(): void;
}

/** Everything adjustable, on one sheet. */
export function comfortSheet(dialog: HTMLDialogElement, comfort: Comfort, actions: SheetActions): void {
  let now = comfort;
  const change = (part: Partial<Comfort>): void => actions.change(now = { ...now, ...part });
  const range = (label: string, key: 'brightness' | 'nature' | 'music' | 'voice', min = 0): HTMLElement => {
    const row = element('label', 'wa-range');
    const input = element('input');
    Object.assign(input, { type: 'range', min: String(min), max: '1', step: '0.05' });
    input.value = String(now[key]);
    input.addEventListener('input', () => change({ [key]: Number(input.value) }));
    row.append(element('span', '', label), input);
    return row;
  };
  const check = (label: string, hint: string, on: boolean, set: (on: boolean) => void): HTMLElement => {
    const row = element('label', 'setting');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = on;
    input.addEventListener('change', () => set(input.checked));
    const text = element('span', '', label);
    if (hint) text.append(element('small', '', hint));
    row.append(text, input);
    return row;
  };
  const choice = (label: string, options: [string, string][], value: string, set: (value: string) => void): HTMLElement => {
    const row = element('label', 'wa-choice');
    const select = element('select');
    for (const [v, text] of options) select.append(new Option(text, v, false, v === value));
    select.addEventListener('change', () => set(select.value));
    row.append(element('span', '', label), select);
    return row;
  };

  const parts: HTMLElement[] = [element('h2', '', 'Comfort')];
  if (actions.rest) parts.push(button('Screen off, only sound', actions.rest, 'button primary wa-wide'));
  if (actions.go) {
    const places = element('div', 'wa-places');
    for (const [place, name] of [['village', 'Village'], ['museum', 'Museum'], ['lake', 'Lake']] as const) places.append(button(name, () => actions.go!(place)));
    parts.push(places);
  }
  parts.push(range('Brightness', 'brightness', 0.25));
  if (actions.sound !== null) parts.push(check('Sound', '', actions.sound, actions.setSound));
  parts.push(
    range('Nature', 'nature'), range('Music', 'music'),
    choice('Steady noise', [['none', 'None'], ['pink', 'Soft, like rain'], ['brown', 'Deep, like a waterfall']], now.noise, (v) => change({ noise: v as Comfort['noise'] })),
  );
  if (actions.speaks) parts.push(check('A quiet voice', 'Says the words, so your eyes can stay closed', now.spoken, (spoken) => change({ spoken })), range('Voice', 'voice'));
  parts.push(
    choice('When left alone, sound fades', [['10', 'after 10 minutes'], ['20', 'after 20 minutes'], ['45', 'after 45 minutes'], ['90', 'after 90 minutes'], ['0', 'never']], String(now.quietAfter), (v) => change({ quietAfter: Number(v) })),
    check('Hold the black screen open', 'For phones that cut the sound when they lock. Uses a little more battery.', now.awake, (awake) => change({ awake })),
    element('p', 'wa-small', 'This is a place to rest, not a treatment. If sleep is often hard for you, a doctor can help you find what works.'),
    button('Done', () => dialog.close(), 'button wa-wide'),
  );
  dialog.replaceChildren(...parts);
}
