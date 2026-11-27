import { describe, expect, it } from 'vitest';
import { AKAKCE, AMAZON, runSearch, TRENDYOL, VATAN, type Offer, type SearchPorts, type SearchSnapshot } from '../../src/domain/index.ts';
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

async function search(p: SearchPorts, stopAfter?: (s: SearchSnapshot) => boolean): Promise<SearchSnapshot[]> {
  const seen: SearchSnapshot[] = [];
  const signal = { aborted: false };
  await runSearch({ listing: { title: TITLE }, imageUrl: 'https://img/ref.jpg' }, settings, p, (s) => {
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
    expect(last?.aggregatePages).toHaveLength(1);
    expect(last?.results.some((r) => r.offer.sellerCount !== null)).toBe(false);
    const amazon = last?.results.find((r) => r.offer.sourceId === AMAZON.id);
    expect(amazon?.offer).toMatchObject({ verified: true, price: 6300 });
    expect(amazon?.offer.listing.imageHash).toBe('0f0f0f0f0f0f0f0f');
    expect(last?.results.find((r) => r.offer.seller === 'MediaMarkt')?.offer.verified).toBe(false);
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

  it('stops where it was given up', async () => {
    const seen = await search(ports(), (s) => s.phase === 'expand');
    expect(seen.at(-1)?.phase).toBe('expand');
  });
});
