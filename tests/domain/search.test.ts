import { describe, expect, it } from 'vitest';
import { AKAKCE, AMAZON, IKEA, runSearch, TRENDYOL, VATAN, withoutTracking, type Offer, type SearchPorts, type SearchRequest, type SearchSnapshot } from '../../src/domain/index.ts';
import { makeOffer } from '../../src/sources/parse-utils.ts';

// The pipeline over hand-made ports: what gital's WebView ports must answer, with no page and no DOM.
const TITLE = 'Philips HD9650/90 XXL Airfryer';
const offer = (source: typeof AKAKCE, url: string, price: number, extra: Partial<Offer> = {}): Offer => ({
  ...makeOffer(source, { title: TITLE, url, price, imageUrl: `${url}.jpg` }),
  ...extra,
});
const settings = { disabledSources: [VATAN.id], queriesPerSource: 1, verifyTop: 5, expandAggregates: 2 };

function ports(overrides: Partial<SearchPorts> = {}): SearchPorts {
  return {
    sources: [AKAKCE, AMAZON, TRENDYOL, VATAN],
    readSearch: async (source) => {
      if (source.id === TRENDYOL.id) return { ok: false, blocked: true, error: 'challenge' };
      const found = source.id === AKAKCE.id
        ? [offer(AKAKCE, 'https://www.akakce.com/airfryer/en-ucuz-philips-hd9650-90-fiyati,1.html', 6000, { sellerCount: 12 })]
        : [offer(AMAZON, 'https://www.amazon.com.tr/dp/B0X', 6400)];
      return { ok: true, value: { offers: found, method: 'test' }, finalUrl: source.origin, via: 'fetch' };
    },
    readSellers: async () => ({
      ok: true,
      value: { offers: [offer(AKAKCE, 'https://www.akakce.com/c/?p=1', 5900, { seller: 'MediaMarkt' })], method: 'astro' },
      finalUrl: AKAKCE.origin,
      via: 'fetch',
    }),
    readProductPage: async (sourceId, url) => ({
      ok: true,
      // The Akakçe seller row's redirect stayed on Akakçe: its own page is not the store's.
      finalUrl: sourceId === AKAKCE.id ? `${AKAKCE.origin}/x` : url,
      via: 'fetch',
      value: { listing: { title: TITLE }, price: 6300, image: null, inStock: true },
    }),
    fingerprint: async () => ({ hash: '0f0f0f0f0f0f0f0f', color: 'black' }),
    later: (task) => {
      queueMicrotask(task);
      return () => {};
    },
    ...overrides,
  };
}

async function search(
  p: SearchPorts,
  stopAfter?: (s: SearchSnapshot) => boolean,
  request: SearchRequest = { listing: { title: TITLE }, imageUrl: 'https://img/ref.jpg' },
  config = settings,
): Promise<SearchSnapshot[]> {
  const seen: SearchSnapshot[] = [];
  const signal = { aborted: false };
  await runSearch(request, config, p, (s) => {
    seen.push(s);
    if (stopAfter?.(s)) signal.aborted = true;
  }, signal);
  return seen;
}

describe('the search pipeline over ports', () => {
  it('reads every enabled source, lists sellers, fingerprints and verifies through the host', async () => {
    const last = (await search(ports())).at(-1);
    expect(last?.phase).toBe('done');
    const state = Object.fromEntries(last?.sources.map((s) => [s.id, s.state]) ?? []);
    expect(state).toEqual({ akakce: 'ok', amazon: 'ok', trendyol: 'blocked', vatan: 'disabled' });
    expect(last?.sources.filter((s) => s.background).map((s) => s.id)).toEqual([AKAKCE.id]);
    expect(last?.results.some((r) => r.offer.sourceKind === 'aggregator')).toBe(false);
    const amazon = last?.results.find((r) => r.offer.sourceId === AMAZON.id);
    expect(amazon?.offer).toMatchObject({ verified: true, price: 6300 });
    expect(amazon?.offer.listing.imageHash).toBe('0f0f0f0f0f0f0f0f');
    // The seller row's redirect stayed on Akakçe: the store's own price was never read, so it is not shown.
    expect(last?.results.some((r) => /MediaMarkt/.test(`${r.offer.sourceName} ${r.offer.seller}`))).toBe(false);
  });

  it("shows an aggregator's seller row as the store's own offer once the store's page gives its price", async () => {
    const store = 'https://www.mediamarkt.com.tr/tr/product/_philips-hd9650.html';
    const last = (await search(ports({
      readProductPage: async (sourceId, url) => ({
        ok: true,
        finalUrl: sourceId === AKAKCE.id ? `${store}?utm_source=akakce&tag=akakcetr-21&magaza=a` : url,
        via: 'fetch',
        value: { listing: { title: TITLE }, price: 5950, image: null, inStock: true },
      }),
    }))).at(-1);
    const row = last?.results.find((r) => r.offer.sourceName === 'MediaMarkt');
    expect(row?.offer).toMatchObject({ sourceKind: 'store', seller: null, verified: true, price: 5950, url: `${store}?magaza=a` });
  });

  it('asks only the stores that sell the kind of product', async () => {
    const last = (await search(ports({ sources: [AKAKCE, AMAZON, IKEA] }))).at(-1);
    expect(last?.sources.map((s) => s.id)).toEqual([AKAKCE.id, AMAZON.id]);
  });

  it('keeps going when the host cannot read a page or draw an image', async () => {
    const last = (await search(ports({
      readSearch: async () => ({ ok: false, blocked: false, error: 'HTTP 500' }),
      fingerprint: async () => null,
    }))).at(-1);
    expect(last?.phase).toBe('done');
    expect(last?.sources.find((s) => s.id === AMAZON.id)).toMatchObject({ state: 'error', detail: 'HTTP 500' });
    expect(last?.results).toHaveLength(0);
  });

  it.each(['search', 'expand', 'images', 'verify'] as const)('stops where it was given up, in the %s phase', async (phase) => {
    const seen = await search(ports(), (s) => s.phase === phase);
    expect(seen.at(-1)?.phase).toBe(phase);
  });

  it('asks a wider query only when the first found too little', async () => {
    const asked: Record<string, number> = {};
    const three = (source: typeof AKAKCE) => [1, 2, 3].map((n) => offer(source, `https://${source.id}.test/${n}`, 6000 + n));
    await search(ports({
      readSearch: async (source) => {
        asked[source.id] = (asked[source.id] ?? 0) + 1;
        const found = source.id === AMAZON.id ? three(AMAZON) : [offer(source, `https://${source.id}.test/1`, 6000, { listing: { title: `${TITLE} Refill`, price: 6000 } })];
        return { ok: true, value: { offers: found, method: 'test' }, finalUrl: source.origin, via: 'fetch' };
      },
    }), undefined, undefined, { ...settings, queriesPerSource: 2 });
    expect(asked[AMAZON.id]).toBe(1);
    expect(asked[AKAKCE.id]).toBeGreaterThan(1);
  });

  it('lists the models a typed text names, once the search is done', async () => {
    const seen = await search(ports(), undefined, { listing: { title: 'Philips Airfryer' }, models: true });
    expect(seen.at(-1)?.models).toBeDefined();
    expect(seen.filter((s) => s.phase !== 'done').every((s) => s.models === undefined)).toBe(true);
  });

  it('calls a source empty that found nothing, and one with no query to ask the same', async () => {
    const none = await search(ports({ readSearch: async (source) => ({ ok: true, value: { offers: [], method: 'none' }, finalUrl: source.origin, via: 'fetch' }) }));
    expect(none.at(-1)?.sources.find((s) => s.id === AMAZON.id)).toMatchObject({ state: 'empty', method: 'none' });
    const short = await search(ports(), undefined, { listing: { title: 'Ab' } });
    expect(short.at(-1)?.sources.find((s) => s.id === AMAZON.id)).toMatchObject({ state: 'empty', count: 0 });
  });

  it('keeps the offers it has when an aggregator cannot list its sellers', async () => {
    const last = (await search(ports({ readSellers: async () => ({ ok: false, blocked: false, error: 'HTTP 500' }) }))).at(-1);
    expect(last?.results.some((r) => r.offer.sourceName === 'MediaMarkt')).toBe(false);
    expect(last?.results.some((r) => r.offer.sourceId === AMAZON.id)).toBe(true);
  });

  it("keeps an offer's own price, stock and photo where its page says none, and takes the warranty the page states", async () => {
    const last = (await search(ports({
      readSearch: async (source) => ({
        ok: true,
        value: { offers: [offer(source, 'https://www.amazon.com.tr/dp/B0X', 6400, { imageUrl: null, inStock: true })], method: 'test' },
        finalUrl: source.origin,
        via: 'fetch',
      }),
      readProductPage: async (_id, url) => ({
        ok: true,
        finalUrl: url,
        via: 'fetch',
        value: { listing: { title: `${TITLE} (Philips Türkiye Garantili)` }, price: null, image: 'https://img/page.jpg', inStock: null },
      }),
    }), undefined, { listing: { title: TITLE } })).at(-1);
    const row = last?.results.find((r) => r.offer.sourceId === AMAZON.id);
    expect(row?.offer).toMatchObject({ price: 6400, inStock: true, imageUrl: 'https://img/page.jpg', verified: false });
    expect(row?.offer.listing.title).toContain('Garantili');
  });

  it("names a store from its seller row even when the store's page is at no web address", async () => {
    const last = (await search(ports({
      readSellers: async () => ({
        ok: true,
        value: { offers: [offer(AKAKCE, 'https://www.akakce.com/c/?p=2', 5800, { seller: ' · CaseOnn' })], method: 'astro' },
        finalUrl: AKAKCE.origin,
        via: 'fetch',
      }),
      readProductPage: async (sourceId, url) => ({
        ok: true,
        finalUrl: sourceId === AKAKCE.id ? 'app://case-onn/p1' : url,
        via: 'fetch',
        value: { listing: { title: TITLE }, price: 5800, image: null, inStock: true },
      }),
    }))).at(-1);
    expect(last?.results.find((r) => r.offer.seller === 'CaseOnn')?.offer).toMatchObject({ sourceId: 'app://case-onn/p1', sourceName: 'app://case-onn/p1', sourceKind: 'store' });
  });
});

describe('tracking in a link', () => {
  it.each([
    ['https://shop.test/p/1', 'https://shop.test/p/1'],
    ['https://shop.test/p/1?tag=a&utm_source=b#top', 'https://shop.test/p/1#top'],
    ['https://shop.test/p/1?color=red&tag=a', 'https://shop.test/p/1?color=red'],
  ])('keeps what picks the option in %s', (url, expected) => {
    expect(withoutTracking(url)).toBe(expected);
  });
});
