import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOMParser as LinkedomParser } from 'linkedom';
import { DEFAULT_SETTINGS } from '../../src/data/settings.ts';
import type { SearchSnapshot } from '../../src/domain/index.ts';
import { redirectTarget, runSearch } from '../../src/services/search.ts';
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
  it('searches the stores that sell the product, reads Akakçe in the background and keeps blocked sources visible', async () => {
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
    expect(state).toMatchObject({ akakce: 'ok', amazon: 'ok', mediamarkt: 'ok', vatan: 'ok', trendyol: 'blocked' });
    // A phone is not looked for at IKEA.
    expect(state).not.toHaveProperty('ikea');
    // Akakçe's rows lead to stores' pages the fixtures do not hold: none is shown.
    expect(snap.results.some((s) => s.offer.sourceKind === 'aggregator')).toBe(false);

    const same = snap.results.filter((s) => s.match.band === 'same');
    expect(new Set(same.map((s) => s.offer.sourceId))).toEqual(new Set(['amazon', 'mediamarkt', 'vatan']));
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

describe("Akakçe's seller link", () => {
  it('is followed to the store page its meta refresh names', () => {
    vi.stubGlobal('DOMParser', LinkedomParser);
    const page =
      '<html><head><title>Amazon.com.tr sitesine yönlendiriliyorsunuz</title><noscript><meta http-equiv="refresh" content="1; url=https://www.amazon.com.tr/dp/B0HJB13SSR?tag=akakcetr-21"></noscript></head><body></body></html>';
    expect(redirectTarget(page, 'https://www.akakce.com/r/?pr=1')).toBe('https://www.amazon.com.tr/dp/B0HJB13SSR?tag=akakcetr-21');
    expect(redirectTarget('<html><head><meta http-equiv="refresh" content="0; url=/arama"></head></html>', 'https://www.akakce.com/r/?pr=1')).toBeNull();
    expect(redirectTarget('<html><body>bir ürün</body></html>', 'https://www.akakce.com/r/?pr=1')).toBeNull();
  });
});
