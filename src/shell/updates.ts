import { registerSW } from 'virtual:pwa-register';
import { button, element } from '../shared/dom';

/**
 * Keeps an offline copy of the app and offers new versions when they arrive.
 * The stylesheet hides the offer during a level, so it never interrupts play.
 */
export function watchForUpdates(): void {
  const update = registerSW({
    onNeedRefresh() {
      if (document.querySelector('.update-note')) return;
      const note = element('div', 'update-note');
      note.setAttribute('role', 'status');
      note.append(element('span', '', 'A new version is ready'), button('Update', () => void update(true)));
      document.body.append(note);
    },
    onRegisteredSW(_url, registration) {
      // An installed app can stay open for days, so look again whenever it comes back into view.
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && navigator.onLine) void registration?.update().catch(() => undefined);
      });
    },
    onRegisterError: (error) => console.warn('Offline play is unavailable.', error),
  });
}
