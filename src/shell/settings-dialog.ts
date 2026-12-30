import { button, element } from '../shared/dom';
import { settings, type Settings } from '../shared/settings';

const OPTIONS: [keyof Settings, string, string][] = [
  ['sound', 'Sound', ''],
  ['dark', 'Dark mode', 'Easier on the eyes at night'],
  ['symbols', 'Color symbols', 'Adds a shape for each color'],
  ['calm', 'Less motion', 'Turns off decorative movement'],
];

export function openSettings(): void {
  const dialog = element('dialog', 'dialog');
  const list = element('div', 'settings');
  for (const [key, label, hint] of OPTIONS) {
    const row = element('label', 'setting');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = settings.value[key];
    input.addEventListener('change', () => settings.update({ [key]: input.checked }));
    const text = element('span', '', label);
    if (hint) text.append(element('small', '', hint));
    row.append(text, input);
    list.append(row);
  }
  dialog.append(element('h2', '', 'Settings'), list, button('Done', () => dialog.close(), 'button primary'));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
