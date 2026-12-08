import { describe, expect, it, vi } from 'vitest';
import type { SavedOffer, TrackedItem } from '../../src/data/store.ts';
import { applyOffers, bestOf, mergeChecked, readAgain } from '../../src/data/watch.ts';
import { brokenSources, recordHealth, recordHistory, saveFeedback, updateTracked, type FeedbackRecord } from '../../src/data/store.ts';
import { maxInstallments } from '../../src/domain/installments.ts';

const offer = (id: string, cost: number | null, inStock: boolean | null = true, store = id): SavedOffer => ({
  id, title: id, url: `https://example.test/${id}`, sourceId: 'x', store, price: cost, cost, shipping: 0, inStock,
});
const item = (offers: SavedOffer[], patch: Partial<TrackedItem> = {}): TrackedItem => ({
  id: 'k', title: 'Ürün', request: { listing: { title: 'Ürün' } }, offers, ...bestOf(offers), bestStore: bestOf(offers).store,
  target: null, notifyDrop: true, notifyStock: true, notifyStore: false, history: [], createdAt: 0, lastLight: 0, lastFull: 0, lastNote: null, ...patch,
});

describe('tracking', () => {
  it('reports a drop, a target price and stock coming back', () => {
    const before = item([offer('a', 1000), offer('b', 1100, false)], { target: 950 });
    const { item: after, notes } = applyOffers(before, [offer('a', 940.5), offer('b', 1050, true)], 1, 'light');
    expect(after.best).toBe(940.5);
    expect(after.history).toHaveLength(1);
    // Kuruş are written with both digits.
    expect(notes).toContain('Hedef fiyata indi: 940,50 TL (a)');
    expect(notes.some((n) => n.startsWith('Stoğa girdi'))).toBe(true);
  });

  it('reads a page again without guessing a member price the page does not show', () => {
    const plus = { ...offer('a', 900), price: 1000 };
    expect(readAgain(plus, { price: 1000, inStock: true }).cost, 'the Plus price stands').toBe(900);
    expect(readAgain(plus, { price: 850, inStock: true }).cost, "everyone's price under it is the price; no 750 to ring a target").toBe(850);
    expect(readAgain(plus, { price: 1200, inStock: true }).cost, 'a rise is not added to it').toBe(900);
    const premium = { ...offer('b', 950), price: null };
    expect(readAgain(premium, { price: 1000, inStock: false })).toMatchObject({ cost: 950, inStock: false });
    expect(readAgain({ ...offer('c', 520), price: 500, shipping: 20 }, { price: 450, inStock: null }).cost, 'shipping stays as found').toBe(470);
  });

  it("writes a check into the list as it is now: what the panel did meanwhile and the owner's settings stay", () => {
    const loaded = item([offer('a', 1000)]);
    const checked = applyOffers(loaded, [offer('a', 900)], 5, 'full').item;
    const edited = { ...loaded, target: 850, notifyDrop: false };
    const added = { ...item([offer('n', 10)]), id: 'n' };
    const merged = mergeChecked([edited, added], [loaded], [checked]);
    expect(merged.map((i) => i.id)).toEqual(['k', 'n']);
    expect(merged[0]).toMatchObject({ best: 900, lastFull: 5, target: 850, notifyDrop: false });
    expect(mergeChecked([added], [loaded], [checked]), 'an item removed meanwhile stays removed').toEqual([added]);
    const searched = applyOffers(loaded, [offer('a', 800)], 3, 'full').item;
    expect(mergeChecked([searched], [loaded], [checked]), 'a search the panel finished meanwhile stands').toEqual([searched]);
  });

  it('ignores out-of-stock offers for the best price and keeps quiet without a change', () => {
    const before = item([offer('a', 1000), offer('b', 900, false)]);
    expect(before.best).toBe(1000);
    expect(applyOffers(before, before.offers, 1, 'light').notes).toEqual([]);
  });

  it('flags a reader that failed in the last three searches', () => {
    const fail = { at: 0, state: 'empty', count: 0, method: 'none' };
    const ok = { at: 0, state: 'ok', count: 5, method: 'json-ld' };
    expect(brokenSources({ trendyol: [ok, fail, fail, fail], n11: [fail, fail, ok] })).toEqual(['trendyol']);
  });

  it('knows the BDDK installment limits', () => {
    expect(maxInstallments('phone', 50000, false)).toBeNull();
    expect(maxInstallments('tablet', 20000, false)).toBe(6);
    expect(maxInstallments('tv', 4000, false)).toBe(9);
    expect(maxInstallments('tv', 40000, false)).toBe(4);
  });
});

describe('the stored lists', () => {
  it('let the background check and the panel windows change one after the other', async () => {
    let stored: Record<string, unknown> = { tracked: [], priceHistory: Object.fromEntries([...Array(300).keys()].map((n) => [n, []])) };
    const tick = () => new Promise((done) => setTimeout(done, 0));
    vi.stubGlobal('chrome', {
      storage: { local: { get: async (key: string) => (await tick(), { [key]: stored[key] }), set: async (v: Record<string, unknown>) => void (await tick(), (stored = { ...stored, ...v })) } },
    });
    // The browser's lock manager, as the worker and the panel share it: one holder per name, the rest wait in turn.
    const held = new Map<string, Promise<unknown>>();
    vi.stubGlobal('navigator', {
      locks: {
        request: (name: string, run: () => Promise<unknown>) => {
          const next = (held.get(name) ?? Promise.resolve()).then(run);
          held.set(name, next.catch(() => undefined));
          return next;
        },
      },
    });
    const at = { at: Date.now(), best: 1, store: 's', state: 'ok', count: 1, method: 'x' };
    const add = (k: string) => [updateTracked((list) => [...list, item([], { id: k })]), saveFeedback({ ref: 'r', cand: k } as FeedbackRecord), recordHistory(k, at), recordHealth({ [k]: at })];
    await Promise.all(['a', 'b'].flatMap(add));
    const keys = (kept: unknown) => (Array.isArray(kept) ? kept.map((x: { id?: string; cand?: string }) => x.id ?? x.cand) : Object.keys(kept as object)).slice(-2);
    expect(['tracked', 'feedback', 'priceHistory', 'sourceHealth'].map((key) => keys(stored[key])), 'each change lands on the last').toEqual(Array(4).fill(['a', 'b']));
    expect(Object.keys(stored['priceHistory'] as object), 'under 500, none dropped').toHaveLength(302);
    vi.unstubAllGlobals();
  });
});
