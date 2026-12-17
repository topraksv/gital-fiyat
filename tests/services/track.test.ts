import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BasketItem, SavedOffer, TrackedItem } from '../../src/data/store.ts';
import { bestOf } from '../../src/data/watch.ts';
import type { FullSearchResult, Message, ParsedProduct } from '../../src/services/messages.ts';
import { checkTracked, openNotified } from '../../src/services/track.ts';
import { stubBrowser } from '../fixtures/browser.ts';

afterEach(() => vi.unstubAllGlobals());

const offer = (id: string, cost: number | null, patch: Partial<SavedOffer> = {}): SavedOffer => ({
  id, title: id, url: `https://shop.test/${id}`, sourceId: 'shop', store: id, price: cost, cost, shipping: 0, inStock: true, ...patch,
});
const item = (offers: SavedOffer[], patch: Partial<TrackedItem> = {}): TrackedItem => ({
  id: 'k', title: 'Ürün', request: { listing: { title: 'Ürün' } }, offers, ...bestOf(offers), bestStore: bestOf(offers).store,
  target: null, notifyDrop: true, notifyStock: true, notifyStore: false, history: [], createdAt: 0, lastLight: 0, lastFull: Date.now(), lastNote: null, ...patch,
});
const read = (price: number | null, inStock: boolean | null, patch: Partial<ParsedProduct> = {}): ParsedProduct => ({ ok: true, price, inStock, title: null, brand: null, ...patch });

/** A store page: its status and what the offscreen document reads on it, or the error its fetch throws. */
type Page = { readonly status: number; readonly parsed?: ParsedProduct } | Error;

function browser(stored: Record<string, unknown>, pages: Record<string, Page>, full?: FullSearchResult, offscreen?: Error) {
  const fetched: string[] = [];
  const sent: Message[] = [];
  const shown: { id: string; message: string }[] = [];
  const session: Record<string, string> = {};
  const opened: string[] = [];
  const cleared: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    const page = pages[url];
    if (!page || page instanceof Error) throw page ?? new Error(`no page at ${url}`);
    return { ok: page.status === 200, status: page.status, url, text: async () => url };
  });
  stubBrowser(stored, true, {
    offscreen: {
      Reason: { DOM_PARSER: 'DOM_PARSER' },
      createDocument: async () => {
        if (offscreen) throw offscreen;
      },
      closeDocument: async () => Promise.reject(new Error('no document')),
    },
    // The page's html is its url, so the offscreen stub knows which page it is reading.
    runtime: { sendMessage: async (m: Message) => (sent.push(m), m.type === 'parse-product' ? (pages[m.html] as { parsed?: ParsedProduct }).parsed : full) },
    notifications: {
      create: async (id: string, o: { message: string }) => void shown.push({ id, message: o.message }),
      clear: async (id: string) => void cleared.push(id),
    },
    storage: { session: { set: async (v: Record<string, string>) => void Object.assign(session, v), get: async (id: string) => ({ [id]: session[id] }) } },
    tabs: { create: async ({ url }: { url: string }) => void opened.push(url) },
  });
  return { stored, fetched, sent, shown, session, opened, cleared };
}

const url = (id: string) => `https://shop.test/${id}`;

describe('the tracking check', () => {
  it("reads each offer's own page between full searches, notifies what changed, and reuses the reads for the basket", async () => {
    const offers = [
      offer('a', 1000),
      offer('gone', 1200),
      offer('down', 1300),
      offer('back', 1500, { inStock: false }),
      offer('blank', 1600),
      offer('silent', 1700),
      offer('cimri', 1800, { url: 'https://www.cimri.com/arama?q=x' }),
      offer('broken', 1900),
      offer('other', 2000, { title: 'Apple iPhone 17 Pro 256 GB Siyah' }),
      offer('nocost', null),
      offer('nocost2', null),
      offer('sold', 500, { inStock: false }),
      offer('swapped', 2100, { title: 'Apple iPhone 17 Pro 256 GB Siyah' }),
    ];
    const basket: BasketItem = { id: 'b', title: 'Sepet ürünü', quantity: 1, request: { listing: { title: 'Sepet ürünü' } }, offers: [offer('a', 1000), offer('z', 2000)] };
    const before = item(offers);
    const b = browser({ tracked: [before], basket: [basket] }, {
      [url('a')]: { status: 200, parsed: read(900, true) },
      [url('gone')]: { status: 404 },
      [url('down')]: { status: 500 },
      [url('back')]: { status: 200, parsed: read(null, true, { ok: false }) },
      [url('blank')]: { status: 200, parsed: read(null, null) },
      [url('silent')]: { status: 200 },
      [url('broken')]: new Error('offline'),
      [url('other')]: { status: 200, parsed: read(10, true, { title: 'Samsung Galaxy S25 Ultra 512 GB', brand: 'Samsung' }) },
      [url('swapped')]: { status: 200, parsed: read(null, false, { title: 'Samsung Galaxy S25 Ultra 512 GB', brand: 'Samsung' }) },
      [url('z')]: { status: 200, parsed: read(2100, true) },
    });

    expect(await checkTracked()).toEqual({ checked: 1, notes: ['Ürün: Fiyat düştü: 1.000 TL → 900 TL (a)', 'Ürün: Stoğa girdi: back', 'Sepet toplamı: 1.000 TL → 900 TL'] });

    const [tracked] = b.stored['tracked'] as TrackedItem[];
    expect(tracked!.offers.map((o) => [o.id, o.cost, o.inStock])).toEqual([
      ['a', 900, true], ['gone', 1200, false], ['down', 1300, true], ['back', 1500, true], ['blank', 1600, true], ['silent', 1700, true],
      ['cimri', 1800, true], ['broken', 1900, true], ['other', 2000, true], ['nocost', null, true], ['nocost2', null, true],
      ['sold', 500, false], ['swapped', 2100, true],
    ]);
    expect(tracked!.lastFull, 'a light check').toBe(before.lastFull);
    expect((b.stored['basket'] as BasketItem[])[0]!.offers.map((o) => o.cost)).toEqual([900, 2100]);
    expect(b.fetched.filter((u) => u === url('a')), 'the basket reuses the tracked read').toHaveLength(1);
    expect(b.fetched.some((u) => u.includes('cimri')), 'a Cimri search page is not a store page').toBe(false);
    expect(b.sent.some((m) => m.type === 'full-search')).toBe(false);

    expect(b.shown.map((n) => n.id.replace(/\d+$/, '')), 'one notification an item: a second under its id would clear the first').toEqual(['track:k:', 'basket:']);
    expect(b.shown[0]!.message).toBe('Fiyat düştü: 1.000 TL → 900 TL (a) · Stoğa girdi: back');
    expect(Object.values(b.session), 'the tracked note opens the cheapest offer in stock; the basket note opens nothing').toEqual([url('a')]);
    await openNotified(b.shown[0]!.id);
    await openNotified(b.shown[1]!.id);
    expect(b.opened).toEqual([url('a')]);
    expect(b.cleared).toEqual([b.shown[0]!.id, b.shown[1]!.id]);
  });

  it('searches in full every 6 hours, keeping what a source it could not read still shows', async () => {
    const run = async (full: FullSearchResult | undefined) => {
      const offers = [offer('a', 1000), offer('t', 950, { sourceId: 'tab' }), offer('u', 3000, { sourceId: 'tab' })];
      const b = browser({ tracked: [item(offers, { lastFull: 0 })] }, {
        [url('a')]: { status: 200, parsed: read(990, true) },
        [url('t')]: { status: 200, parsed: read(950, true) },
        [url('u')]: { status: 500 },
      }, full, new Error('Only a single offscreen document may be created.'));
      const result = await checkTracked();
      const [tracked] = b.stored['tracked'] as TrackedItem[];
      return { result, full: tracked!.lastFull > 0, offers: tracked!.offers.map((o) => [o.id, o.cost]), searched: b.sent.filter((m) => m.type === 'full-search').length };
    };

    expect(await run({ ok: true, offers: [offer('n', 800)], unread: ['tab'] })).toEqual({
      result: { checked: 1, notes: ['Ürün: Fiyat düştü: 950 TL → 800 TL (n)'] }, full: true, offers: [['n', 800], ['t', 950]], searched: 1,
    });
    expect(await run({ ok: true, offers: [], unread: [] }), 'found nothing: the saved offers are read again').toMatchObject({ full: true, offers: [['a', 990], ['t', 950], ['u', 3000]] });
    expect(await run({ ok: false, offers: [], unread: [], error: 'x' }), 'failed: a light check, the full search is due again').toMatchObject({ full: false, offers: [['a', 990], ['t', 950], ['u', 3000]] });
    expect(await run(undefined)).toMatchObject({ full: false, searched: 1 });
  });

  it('runs once at a time, does nothing with nothing to check, and fails when no offscreen document opens', async () => {
    browser({}, {});
    const first = checkTracked();
    expect(checkTracked()).toBe(first);
    expect(await first).toEqual({ checked: 0, notes: [] });

    const refused = new Error('offscreen refused');
    browser({ tracked: [item([offer('a', 1000)])] }, {}, undefined, refused);
    await expect(checkTracked()).rejects.toBe(refused);
    browser({}, {});
    expect(await checkTracked(), 'a failed run does not hold the next one').toEqual({ checked: 0, notes: [] });
  });
});
