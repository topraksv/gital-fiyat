import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOMParser as LinkedomParser } from 'linkedom';
import { DEFAULT_SETTINGS } from '../../src/data/settings.ts';
import type { SearchSnapshot, SourceInfo } from '../../src/domain/index.ts';
import { backgroundSearch, extensionPorts, parseProduct, redirectTarget, runSearch } from '../../src/services/search.ts';
import { SOURCES } from '../../src/sources/registry.ts';
import { page } from '../fixtures/page.ts';

const akakceSearch = page('akakce-search');
const akakceProduct = page('akakce-product');
const amazonSearch = page('amazon-search');
const mediamarktSearch = page('mediamarkt-search');
const vatanSearch = page('vatan-search');
const vatanProduct = page('vatan-product');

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

describe('the offscreen document', () => {
  const sent: unknown[] = [];
  const served = (answer: (url: string) => { status: number; html: string }) => {
    vi.stubGlobal('DOMParser', LinkedomParser);
    vi.stubGlobal('fetch', async (url: string) => {
      const r = answer(url);
      return { ok: r.status === 200, status: r.status, url, text: async () => r.html };
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage: async (m: unknown) => (sent.push(m), { ok: false, error: 'test: no tabs' }) } });
  };
  const search = (patch: object = {}) => ({
    type: 'full-search' as const,
    request: { listing: { title: 'Apple iPhone 17 Pro Max 256 GB Kozmik Turuncu (Apple Türkiye Garantili)' } },
    settings: { ...DEFAULT_SETTINGS, queriesPerSource: 1 },
    options: {},
    ...patch,
  });
  const drawnInTabs = SOURCES.filter((s) => s.renderInTab).map((s) => s.id);

  it('reads a store page for the worker, and a page with no product as none', () => {
    vi.stubGlobal('DOMParser', LinkedomParser);
    expect(parseProduct(vatanProduct, 'https://www.vatanbilgisayar.com/p.html')).toMatchObject({ ok: true, price: expect.any(Number), title: expect.any(String) });
    expect(parseProduct('<html><body>yok</body></html>', 'https://x.example/')).toEqual({ ok: false, price: null, inStock: null, title: null, brand: null });
  });

  it("runs a tracked item's full search without tabs, and calls a run that reached no store or failed no search", async () => {
    served(fakeFetch);
    const found = await backgroundSearch(search());
    expect(found.ok).toBe(true);
    expect(found.offers.length).toBeGreaterThan(0);
    expect(found.unread).toEqual([...drawnInTabs, 'trendyol', 'hepsiburada', 'n11', 'pttavm', 'teknosa', 'gurgencler']);
    expect(sent, 'a blocked store is never opened in a tab').toEqual([]);

    served(() => ({ status: 403, html: BLOCKED }));
    expect(await backgroundSearch(search({ request: { listing: { title: 'Samsung Galaxy S25 Ultra 512 GB' } } }))).toMatchObject({ ok: false, offers: [] });

    const failing = Object.defineProperty(search(), 'options', { get: () => { throw new Error('verdicts unreadable'); } });
    expect(await backgroundSearch(failing)).toEqual({ ok: false, offers: [], unread: [], error: 'Error: verdicts unreadable' });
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
    expect(redirectTarget('<meta http-equiv="refresh" content="0; url=https://[bozuk">', 'https://www.akakce.com/r/?pr=1')).toBeNull();
  });

  it('is fetched again at its target, and a target with no product reads as none', async () => {
    vi.stubGlobal('DOMParser', LinkedomParser);
    const redirect = '<html><head><meta http-equiv="refresh" content="0; url=https://www.amazon.com.tr/dp/X1"></head><body>' + 'yönlendirme '.repeat(500) + '</body></html>';
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      const html = url.includes('akakce') ? redirect : '<html><body>' + 'sayfa '.repeat(1000) + '</body></html>';
      return { ok: true, status: 200, url, text: async () => html };
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage: async () => ({ ok: false, error: 'test: no tabs' }) } });
    const ports = extensionPorts(new AbortController().signal);
    const read = await ports.readProductPage('akakce', 'https://www.akakce.com/r/?pr=2');
    expect(asked).toEqual(['https://www.akakce.com/r/?pr=2', 'https://www.amazon.com.tr/dp/X1']);
    expect(read).toMatchObject({ ok: true, value: null });
    expect(await ports.readSellers({ id: 'amazon' } as SourceInfo, 'https://www.amazon.com.tr/dp/X1')).toEqual({ ok: false, blocked: false, error: 'no seller reader' });
    await expect(ports.readSearch({ id: 'yok' } as SourceInfo, 'https://yok.example/')).rejects.toThrow('unknown source yok');
  });
});
