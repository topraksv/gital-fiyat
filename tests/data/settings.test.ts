import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, membershipPrograms, saveSettings } from '../../src/data/settings.ts';

afterEach(() => vi.unstubAllGlobals());

const keep = (kept: Record<string, unknown>) =>
  vi.stubGlobal('chrome', {
    storage: { local: { get: async (key: string) => ({ [key]: kept[key] }), set: async (v: Record<string, unknown>) => void Object.assign(kept, v) } },
  });

describe('settings', () => {
  it('names the programs the owner belongs to as offers write them', () => {
    expect(membershipPrograms({ trendyolPlus: true, hepsiburadaPremium: true, amazonPrime: true })).toEqual(['Trendyol Plus', 'Hepsiburada Premium', 'Amazon Prime']);
    expect(membershipPrograms({ trendyolPlus: false, hepsiburadaPremium: false, amazonPrime: false })).toEqual([]);
  });

  it('fills what an older version did not store with its default, and gives the defaults when nothing is stored', async () => {
    keep({});
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    keep({ settings: { queriesPerSource: 3, memberships: { trendyolPlus: true }, accept: { ignoreSize: true } } });
    expect(await loadSettings()).toEqual({
      ...DEFAULT_SETTINGS,
      queriesPerSource: 3,
      memberships: { ...DEFAULT_SETTINGS.memberships, trendyolPlus: true },
      accept: { ignoreSize: true },
    });
  });

  it('reads back what it saved', async () => {
    const kept: Record<string, unknown> = {};
    keep(kept);
    const settings = { ...DEFAULT_SETTINGS, disabledSources: ['n11'], cards: ['Bonus'], verifyTop: 2 };
    await saveSettings(settings);
    expect(await loadSettings()).toEqual(settings);
  });
});
