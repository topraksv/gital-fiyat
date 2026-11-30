import { describe, expect, it } from 'vitest';
import type { SavedOffer, TrackedItem } from '../../src/data/store.ts';
import { applyOffers, bestOf } from '../../src/data/watch.ts';
import { brokenSources } from '../../src/data/store.ts';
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
