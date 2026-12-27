import { cleanAppearance, type Appearance } from '../data/appearance.ts';

/** The last look drawn, where the page can read it before its first paint: `chrome.storage` answers later than that. */
const MIRROR = 'appearance';

/** A browser told to block site data throws on `localStorage`. What is kept there is a convenience, and the panel opens without it. */
export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Nothing is lost: see `recall`.
  }
}

/** Puts a look on the page: the kit's tokens.css and parts.css read these three attributes. No scheme is the system's. */
export function wear(look: Appearance): void {
  const page = document.documentElement;
  if (look.theme === 'system') delete page.dataset['scheme'];
  else page.dataset['scheme'] = look.theme;
  page.dataset['palette'] = look.palette;
  page.toggleAttribute('data-flat', look.flat);
  remember(MIRROR, JSON.stringify(look));
}

export function wearLast(): void {
  wear(cleanAppearance(JSON.parse(recall(MIRROR) ?? 'null')));
}
