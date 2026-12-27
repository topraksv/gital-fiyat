import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanAppearance, DEFAULT_APPEARANCE, loadAppearance, PALETTE_IDS, saveAppearance, THEMES } from '../../src/data/appearance.ts';
import { stubBrowser, unreadable } from '../fixtures/browser.ts';

afterEach(() => vi.unstubAllGlobals());

describe('appearance', () => {
  it('opens on the system scheme, Amber, the living ground and glass when nothing is stored, and writes nothing by reading', async () => {
    const stored = stubBrowser({});
    expect(await loadAppearance()).toEqual({ theme: 'system', palette: 'clay', ground: true, flat: false });
    expect(stored).toEqual({});
  });

  it('offers the three schemes and the three palettes', () => {
    expect(THEMES).toEqual(['system', 'light', 'dark']);
    expect(PALETTE_IDS).toEqual(['clay', 'ocean', 'sage']);
  });

  it('keeps what two panels chose at the same moment, under a key the settings form never rewrites', async () => {
    const stored = stubBrowser({ settings: { verifyTop: 2 } });
    const [first, second] = await Promise.all([saveAppearance({ palette: 'ocean' }), saveAppearance({ flat: true })]);
    expect(first).toEqual({ ...DEFAULT_APPEARANCE, palette: 'ocean' });
    expect(second).toEqual({ ...DEFAULT_APPEARANCE, palette: 'ocean', flat: true });
    expect(stored).toEqual({ settings: { verifyTop: 2 }, appearance: { palette: 'ocean', flat: true } });
    expect(await loadAppearance()).toEqual(second);
  });

  it("leaves a later version's palette stored while it draws the default for it", async () => {
    const stored = stubBrowser({ appearance: { theme: 'dark', palette: 'violet' } });
    expect(await saveAppearance({ ground: false })).toEqual({ theme: 'dark', palette: 'clay', ground: false, flat: false });
    expect(stored['appearance']).toEqual({ theme: 'dark', palette: 'violet', ground: false });
  });

  it('stores nothing over a value it could not read', async () => {
    const stored = stubBrowser({ appearance: { palette: 'sage' } }, false);
    await expect(saveAppearance({ flat: true })).rejects.toBe(unreadable);
    await expect(loadAppearance()).rejects.toBe(unreadable);
    expect(stored).toEqual({ appearance: { palette: 'sage' } });
  });

  it('takes each value it knows and the default for each it does not', () => {
    expect(cleanAppearance({ theme: 'light', palette: 'violet', ground: 'yes', flat: true })).toEqual({ ...DEFAULT_APPEARANCE, theme: 'light', flat: true });
    expect(cleanAppearance({ theme: 'sepia', palette: 'sage', ground: false, flat: 1 })).toEqual({ ...DEFAULT_APPEARANCE, palette: 'sage', ground: false });
    for (const damaged of [null, 'dark', 7, []]) expect(cleanAppearance(damaged)).toEqual(DEFAULT_APPEARANCE);
  });
});
