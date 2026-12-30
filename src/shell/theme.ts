import { settings } from '../shared/settings';
import { installWood } from '../shared/wood';

/** Keeps the whole page light or dark, as chosen in the settings. */
export function installTheme(): void {
  let shown: boolean | null = null;
  settings.follow(({ dark }) => {
    if (dark === shown) return;
    shown = dark;
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = dark ? '#17211a' : '#4f6f3c';
    installWood(dark);
    // index.html reads this before the first paint, so opening the app in the dark doesn't flash.
    try {
      localStorage.setItem('dark', dark ? '1' : '');
    } catch { /* Only the flash returns. */ }
  });
}
