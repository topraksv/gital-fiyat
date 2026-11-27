import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOMParser as LinkedomParser } from 'linkedom';
import { DEFAULT_SETTINGS } from '../../src/data/settings.ts';
import type { SearchSnapshot } from '../../src/domain/index.ts';
import { runSearch } from '../../src/services/search.ts';
import akakceSearch from '../fixtures/pages/akakce-search.html?raw';
import akakceProduct from '../fixtures/pages/akakce-product.html?raw';
import amazonSearch from '../fixtures/pages/amazon-search.html?raw';
import mediamarktSearch from '../fixtures/pages/mediamarkt-search.html?raw';
import vatanSearch from '../fixtures/pages/vatan-search.html?raw';
import vatanProduct from '../fixtures/pages/vatan-product.html?raw';

const BLOCKED = '<html><head><title>Attention Required! | Cloudflare</title></head><body>cf-chl-</body></html>';

/** Serves captured pages; sites that blocked command-line requests answer with a Cloudflare page. */
function fakeFetch(url: string): { status: number; html: string } {
  const u = new URL(url);
  if (u.hostname === 'www.akakce.com') return { status: 200, html: u.pathname.startsWith('/arama') ? akakceSearch : akakceProduct };
  if (u.hostname === 'www.amazon.com.tr') return u.pathname === '/s' ? { status: 200, html: amazonSearch } : { status: 404, html: '' };
  if (u.hostname === 'www.mediamarkt.com.tr') return u.pathname.includes('search') ? { status: 200, html: mediamarktSearch } : { status: 404, html: '' };
  if (u.hostname === 'www.vatanbilgisayar.com') return { status: 200, html: u.pathname.startsWith('/arama') ? vatanSearch : vatanProduct };
  return { status: 403, html: BLOCKED };
}

afterEach(() => vi.unstubAllGlobals());

describe('runSearch with captured pages', () => {
  it('searches all sources, lists aggregator sellers and keeps blocked sources visible', async () => {
    vi.stubGlobal('DOMParser', LinkedomParser);
    vi.stubGlobal('fetch', async (url: string) => {
      const r = fakeFetch(url);
      return { ok: r.status === 200, status: r.status, url, text: async () => r.html };
    });
    // Background-tab fallback is not available in tests.
    vi.stubGlobal('chrome', { runtime: { sendMessage: async () => ({ ok: false, error: 'test: no tabs' }) } });

    let last: SearchSnapshot | null = null;
    await runSearch(
      { listing: { title: 'Apple iPhone 17 Pro Max 256 GB Kozmik Turuncu (Apple Türkiye Garantili)' } },
      { ...DEFAULT_SETTINGS, queriesPerSource: 1 },
      (s) => {
        last = s;
      },
      new AbortController().signal,
    );

    const snap = last as unknown as SearchSnapshot;
    expect(snap.phase).toBe('done');
    const state = Object.fromEntries(snap.sources.map((s) => [s.id, s.state]));
    expect(state).toMatchObject({ akakce: 'ok', amazon: 'ok', mediamarkt: 'ok', vatan: 'ok', trendyol: 'blocked', ikea: 'blocked' });

    // Akakçe search → product page → one offer per seller; the summary row itself is hidden.
    expect(snap.aggregatePages.length).toBeGreaterThan(0);
    expect(snap.results.some((s) => s.offer.id.startsWith('akakce:pg-'))).toBe(true);

    const same = snap.results.filter((s) => s.match.band === 'same');
    expect(same.length).toBeGreaterThan(3);
    for (const s of same) {
      expect(s.identity.isAccessory).toBe(false);
      expect(s.identity.warranty).not.toBe('importer');
    }
    // Cheapest first inside "same".
    const prices = same.map((s) => s.netPrice ?? Infinity);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);

    // The Vatan product page in the fixtures shows another product: it must not overwrite the offer.
    const vatanOffer = snap.results.find((s) => s.offer.sourceId === 'vatan' && s.offer.title.includes('17 Pro Max 256 GB'));
    expect(vatanOffer?.offer.verified).toBe(false);
  });
});
