export type Theme = 'system' | 'light' | 'dark';
export type PaletteId = 'clay' | 'ocean' | 'sage';

/**
 * How the panel looks. Kept under its own key, apart from `settings`: the settings form rebuilds that object whole
 * on every change and every result is rescored after it, and neither may happen to a theme.
 */
export interface Appearance {
  readonly theme: Theme;
  readonly palette: PaletteId;
  /** The living ground behind the panel; off leaves a still picture of it. */
  readonly ground: boolean;
  /** "Saydamlığı azalt": glass surfaces are drawn solid. */
  readonly flat: boolean;
}

export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
/** The family's three palettes, by the ids the kit's theme gives them. */
export const PALETTE_IDS: readonly PaletteId[] = ['clay', 'ocean', 'sage'];

export const DEFAULT_APPEARANCE: Appearance = { theme: 'system', palette: 'clay', ground: true, flat: false };

const KEY = 'appearance';

const known = <T extends string>(all: readonly T[], value: unknown, fallback: T): T => all.find((one) => one === value) ?? fallback;
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

const record = (stored: unknown): Record<string, unknown> => (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;

/** A value this version does not know (a later version's palette, a damaged entry) reads as its default, so the panel never opens unstyled. */
export function cleanAppearance(stored: unknown): Appearance {
  const kept = record(stored);
  return {
    theme: known(THEMES, kept.theme, DEFAULT_APPEARANCE.theme),
    palette: known(PALETTE_IDS, kept.palette, DEFAULT_APPEARANCE.palette),
    ground: flag(kept.ground, DEFAULT_APPEARANCE.ground),
    flat: flag(kept.flat, DEFAULT_APPEARANCE.flat),
  };
}

export async function loadAppearance(): Promise<Appearance> {
  return cleanAppearance((await chrome.storage.local.get(KEY))[KEY]);
}

/**
 * Stores only what was chosen, over what is stored now, and gives back what to draw. Every panel holds a copy, and
 * a whole copy written back would undo another panel's choice; it would also replace a later version's palette,
 * read here as the default, with that default for good. The lock is `store.ts`'s, for the same reason.
 */
export function saveAppearance(chosen: Partial<Appearance>): Promise<Appearance> {
  return navigator.locks.request(KEY, async () => {
    const next = { ...record((await chrome.storage.local.get(KEY))[KEY]), ...chosen };
    await chrome.storage.local.set({ [KEY]: next });
    return cleanAppearance(next);
  });
}
