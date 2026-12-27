import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BasketItem, SavedOffer, TrackedItem } from '../../src/data/store.ts';
import { applyOffers, basketNote, bestOf, keptThroughSearch, mergeBasket, mergeChecked, offersToKeep, readAgain, storeOf } from '../../src/data/watch.ts';
import {
  brokenSources, healthOf, loadBasket, loadFeedback, loadHealth, loadHistory, loadTracked, putBack, recordHealth, recordHistory, removeFeedback, saveFeedback,
  updateBasket, updateTracked, type FeedbackRecord,
} from '../../src/data/store.ts';
import { installmentText, maxInstallments } from '../../src/domain/installments.ts';
import { extractIdentity, scoreOffers, type SearchSnapshot } from '../../src/domain/index.ts';
import { makeOffer } from '../../src/sources/parse-utils.ts';
import { stubBrowser, unreadable } from '../fixtures/browser.ts';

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

  it('tells a change of the cheapest store only when it is cheaper there, and keeps what it knows when nothing can be bought', () => {
    const stores = (patch: Partial<TrackedItem>) => item([offer('a', 1000, true, 'A'), offer('b', 1100, true, 'B')], { notifyDrop: false, notifyStore: true, ...patch });
    const change = (before: TrackedItem, offers: SavedOffer[]) => applyOffers(before, offers, 1, 'light').notes;
    const cheaperAtB = [offer('a', 1050, true, 'A'), offer('b', 990, true, 'B')];
    expect(change(stores({}), cheaperAtB)).toEqual(['En ucuz mağaza değişti: B']);
    expect(change(stores({}), [offer('a', 900, true, 'A'), offer('b', 990, true, 'B')]), 'the same store').toEqual([]);
    expect(change(stores({}), [offer('a', 1000, false, 'A'), offer('b', 1100, true, 'B')]), 'dearer there').toEqual([]);
    expect(change(stores({ bestStore: null }), cheaperAtB), 'no store known before').toEqual([]);
    expect(change(stores({ notifyStore: false }), cheaperAtB)).toEqual([]);
    expect(change(stores({ best: null }), cheaperAtB), 'no price before').toEqual([]);
    const unnamed = applyOffers(stores({}), [offer('a', 900, true, ''), offer('b', 1100, true, 'B')], 1, 'light');
    expect(unnamed.notes, 'a store without a name').toEqual([]);
    expect(unnamed.item.history, 'is no point of the history').toEqual([]);

    const back = (notifyStock: boolean) => applyOffers(item([offer('a', 1000, false, 'A')], { notifyStock }), [offer('a', 1000, true, 'A')], 1, 'light').notes;
    expect([back(true), back(false)], 'stock coming back is told only to who asked').toEqual([['Stoğa girdi: A'], []]);

    const none = applyOffers(stores({}), [offer('a', 900, false, 'A'), offer('c', null)], 2, 'full');
    expect(none.item).toMatchObject({ best: 1000, bestStore: 'A', history: [], lastLight: 2, lastFull: 2, lastNote: null });

    // A store the background search could not read keeps its saved offer: no silent rise, no false drop after.
    const saved = [{ ...offer('ikea', 900), sourceId: 'ikea' }, { ...offer('ty', 1000), sourceId: 'ty' }];
    const found = [{ ...offer('ty', 1000), sourceId: 'ty' }];
    expect(keptThroughSearch(saved, found, ['ikea'])).toEqual([saved[0]]);
    expect(keptThroughSearch(saved, found, [])).toEqual([]);
    const followed = { ...offer('akakce:pg-1', 800), sourceId: 'hepsiburada' };
    expect(keptThroughSearch([followed], [], ['akakce']), 'a row followed from Akakçe keeps its finder').toEqual([followed]);
    const sameUrl = { ...offer('hb', 800), sourceId: 'hepsiburada', url: followed.url };
    expect(keptThroughSearch([sameUrl], [followed], ['hepsiburada']), 'the page found again by another source is not kept twice').toEqual([]);
  });

  it('reads a page again without guessing a member price the page does not show', () => {
    const plus = { ...offer('a', 900), price: 1000 };
    expect(readAgain(plus, { price: 1000, inStock: true }).cost, 'the Plus price stands').toBe(900);
    expect(readAgain(plus, { price: 850, inStock: true }).cost, "everyone's price under it is the price; no 750 to ring a target").toBe(850);
    expect(readAgain(plus, { price: 1200, inStock: true }).cost, 'a rise is not added to it').toBe(900);
    const premium = { ...offer('b', 950), price: null };
    expect(readAgain(premium, { price: 1000, inStock: false })).toMatchObject({ cost: 950, inStock: false });
    expect(readAgain({ ...offer('c', 520), price: 500, shipping: 20 }, { price: 450, inStock: null }).cost, 'shipping stays as found').toBe(470);
    expect(readAgain({ ...offer('d', 400), price: 500, shipping: null }, { price: 450, inStock: true }).cost, 'none is added when none is known').toBe(400);
    expect(readAgain({ ...offer('e', 500), price: 500, shipping: null }, { price: 450, inStock: true }).cost).toBe(450);
    const sold = { ...offer('f', 800), inStock: false };
    expect(readAgain(sold, { price: null, inStock: true }), 'in stock with no price is no live 800: the search reads it').toEqual(sold);
    expect(readAgain(offer('g', 800), { price: null, inStock: false }), 'a sold-out page with no price is read').toMatchObject({ cost: 800, inStock: false });
    const pro = { ...offer('f', 90000), title: 'Apple iPhone 17 Pro Max 256 GB' };
    expect(readAgain(pro, { price: 60000, inStock: true, title: 'Apple iPhone 17 256 GB' }).cost, 'another model on the page is not its price').toBe(90000);
    expect(readAgain(pro, { price: 85000, inStock: true, title: 'Apple iPhone 17 Pro Max 256 GB' }).cost).toBe(85000);
    const glass = { ...offer('g', 300), title: "Paşabahçe Timeless 6'lı Su Bardağı" };
    expect(readAgain(glass, { price: 250, inStock: true, title: "Timeless 6'lı Su Bardağı", brand: 'Paşabahçe' }).cost, 'the page names its brand apart').toBe(250);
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

  it("tells a basket's changed total once, only over the same priced items, and writes it into the basket as it is now", () => {
    const line = (id: string, offers: SavedOffer[], quantity = 1): BasketItem => ({ id, title: id, quantity, request: { listing: { title: id } }, offers });
    const before = [line('a', [offer('a1', 1000)], 2), line('b', [{ ...offer('b1', 500), shipping: null }])];
    expect(basketNote(before, [line('a', [offer('a1', 900)], 2), line('b', [offer('b1', 500)])])).toBe('Sepet toplamı: 2.500 TL → 2.300 TL');
    expect(basketNote(before, [line('a', [offer('a1', 1100)], 2), line('b', [offer('b1', 500)])])).toBe('Sepet toplamı: 2.500 TL → 2.700 TL');
    expect(basketNote(before, [line('a', [offer('a1', 1010)], 2), line('b', [offer('b1', 500)])])).toBeNull();
    // Out of stock is not a cheaper basket.
    expect(basketNote(before, [line('a', [offer('a1', 1000)], 2), line('b', [offer('b1', 500, false)])])).toBeNull();
    expect(basketNote([], [])).toBeNull();
    // One out of stock for days does not mute the rest.
    const gone = [line('a', [offer('a1', 1000, false)], 2), line('b', [offer('b1', 500)])];
    expect(basketNote(gone, [line('a', [offer('a1', 1000, false)], 2), line('b', [offer('b1', 400)])])).toBe('Sepet toplamı: 500 TL → 400 TL');

    const checked = [line('a', [offer('a1', 900)], 2), line('b', [offer('b1', 400)])];
    const stored = [line('a', [offer('a1', 1000)], 3), line('b', [offer('b2', 450)]), line('c', [offer('c1', 10)])];
    const merged = mergeBasket(stored, before, checked);
    expect(merged.map((i) => [i.id, i.quantity, i.offers[0]?.cost])).toEqual([['a', 3, 900], ['b', 1, 450], ['c', 1, 10]]);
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
    expect(maxInstallments('tv', null, false)).toBe(4);
    expect(maxInstallments('phone', 50000, true)).toBe(12);
    for (const [category, limit] of [['beauty', null], ['office', null], ['laptop', 12], ['desktop', 12], ['monitor', 4], ['audio', 4], ['wearable', 4], ['console', 4], ['camera', 4], ['computer-parts', 4], ['large-appliance', 9], ['small-appliance', 9], ['furniture', 9], ['jewelry', 3], ['kitchen', 12]] as const)
      expect(maxInstallments(category, 1000, false)).toBe(limit);
    expect(maxInstallments(null, 1000, false)).toBe(12);
  });

  it('says the installment limit, and why a phone has none', () => {
    expect(installmentText('phone', 50000, false)).toBe('Sıfır telefonda kredi kartına taksit yok (BDDK)');
    expect(installmentText('office', 50000, false)).toBe('Bu kategoride kredi kartına taksit yok (BDDK)');
    expect(installmentText('tablet', 5000, false)).toBe('Kredi kartıyla en çok 6 taksit (BDDK)');
  });
});

describe('what is kept of a search', () => {
  const source = { id: 't', name: 'Test', kind: 'store' } as const;
  const listing = (title: string, price: number | null, seller: string | null = null) =>
    makeOffer(source, { title, url: `https://shop.example/${encodeURIComponent(title)}`, price, seller });

  it('names the store as the seller row does', () => {
    expect(storeOf({ seller: null, sourceName: 'Akakçe', sourceKind: 'aggregator' })).toBe('Akakçe');
    expect(storeOf({ seller: 'Z', sourceName: 'Akakçe', sourceKind: 'aggregator' })).toBe('Z');
    expect(storeOf({ seller: 'Z', sourceName: 'Trendyol', sourceKind: 'store' })).toBe('Trendyol · Z');
    expect(storeOf({ seller: 'Z', sourceName: 'Trendyol' })).toBe('Z');
  });

  it('keeps the offers a price is quoted from: the sure ones, else the same ones, else the near ones', () => {
    const reference = extractIdentity({ title: 'Arzum AR3149 Teacharm Çay Makinesi', color: 'Sorgül Buğdayı' });
    const sure = scoreOffers(reference, [listing('Arzum AR3149 Teacharm Çay Makinesi, Sorgül Buğdayı', 2000, 'Mağaza'), listing('ARZUM AR3149 Teacharm Çay Makinesi', 1500), listing('Arzum AR3149 Teacharm Çay Makinesi, Sorgül Buğdayı', null)]);
    expect(offersToKeep(sure)).toMatchObject([{ store: 'Test · Mağaza', cost: 2000, price: 2000, sourceId: 't' }]);
    const same = scoreOffers(reference, [listing('ARZUM AR3149 Teacharm Çay Makinesi', 1500), listing('Arzum AR3149 Teacharm Çay Makinesi Kırmızı', 1700)]);
    expect(offersToKeep(same).map((o) => [o.store, o.cost])).toEqual([['Test', 1500]]);
    const yellow = extractIdentity({ title: 'Karcher SC 2 EasyFix Buharlı Temizleyici Sarı', price: 6599 });
    const near = scoreOffers(yellow, [1500, 6999, 7100, 7200].map((p) => listing('Karcher SC 2 EasyFix Buharlı Temizleyici Beyaz', p, p === 7100 ? 'Z' : null)));
    expect(offersToKeep(near, 2).map((o) => [o.store, o.cost])).toEqual([['Test', 6999], ['Test · Z', 7100]]);
  });
});

describe('the stored lists', () => {
  afterEach(() => vi.unstubAllGlobals());
  const point = (at: number) => ({ at, best: 1, store: 's' });
  const basket = { id: 'b', title: 'Ürün', quantity: 2, request: { listing: { title: 'Ürün' } }, offers: [] };

  it('let the background check and the panel windows change one after the other', async () => {
    const stored = stubBrowser({ tracked: [], priceHistory: Object.fromEntries([...Array(300).keys()].map((n) => [n, []])) });
    const at = { at: Date.now(), best: 1, store: 's', state: 'ok', count: 1, method: 'x' };
    const add = (k: string) => [updateTracked((list) => [...list, item([], { id: k })]), saveFeedback({ ref: 'r', cand: k } as FeedbackRecord), recordHistory(k, at), recordHealth({ [k]: at })];
    await Promise.all(['a', 'b'].flatMap(add));
    const keys = (kept: unknown) => (Array.isArray(kept) ? kept.map((x: { id?: string; cand?: string }) => x.id ?? x.cand) : Object.keys(kept as object)).slice(-2);
    expect(['tracked', 'feedback', 'priceHistory', 'sourceHealth'].map((key) => keys(stored[key])), 'each change lands on the last').toEqual(Array(4).fill(['a', 'b']));
    expect(Object.keys(stored['priceHistory'] as object), 'under 500, none dropped').toHaveLength(302);
  });

  it('reads each list as kept, an empty one when none is kept, and fails a change it cannot read', async () => {
    const tracked = item([offer('a', 5)]);
    const health = { x: [{ at: 1, state: 'ok', count: 2, method: 'json-ld' }] };
    const feedback = { ref: 'r', cand: 'c' } as FeedbackRecord;
    stubBrowser({ tracked: [tracked], basket: [basket], sourceHealth: health, feedback: [feedback], priceHistory: { k: [point(1)] } });
    expect([await loadTracked(), await loadBasket(), await loadHealth(), await loadFeedback()]).toEqual([[tracked], [basket], health, [feedback]]);
    expect([await loadHistory('k'), await loadHistory('other')]).toEqual([[point(1)], []]);

    stubBrowser({});
    expect([await loadTracked(), await loadBasket(), await loadHealth(), await loadFeedback(), await loadHistory('k')]).toEqual([[], [], {}, [], []]);

    stubBrowser({ tracked: [tracked]}, false);
    expect(await loadTracked()).toEqual([]);
    // An empty list written back over an unreadable one would drop everything kept.
    await expect(updateTracked(() => [])).rejects.toBe(unreadable);
  });

  it('keeps one verdict per pair, the newest, until it is removed, and changes the basket as stored', async () => {
    stubBrowser({});
    const verdict = (cand: string, at: number) => ({ ref: 'r', cand, at }) as FeedbackRecord;
    await saveFeedback(verdict('c', 1));
    await saveFeedback(verdict('d', 2));
    expect(await saveFeedback(verdict('c', 3))).toEqual([verdict('d', 2), verdict('c', 3)]);
    expect(await removeFeedback('r', 'd')).toEqual([verdict('c', 3)]);
    expect(await updateBasket((list) => [...list, basket])).toHaveLength(1);
    expect(await loadBasket()).toHaveLength(1);
  });

  it('records the health of the sources that ran to an answer, and puts an undone removal back once', () => {
    const source = (id: string, state: string, method = '') => ({ id, state, count: 2, method });
    const snap = { startedAt: 7, sources: ['disabled', 'waiting', 'running'].map((s) => source(s, s)).concat(source('ok', 'ok', 'cards'), source('blocked', 'blocked')) };
    expect(healthOf(snap as unknown as SearchSnapshot)).toEqual({ ok: { at: 7, state: 'ok', count: 2, method: 'cards' }, blocked: { at: 7, state: 'blocked', count: 2, method: 'none' } });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, quantity: 3 }));
    expect(putBack([a!, c!], b!, 1)).toEqual([a, b, c]);
    expect(putBack([a!, c!, { ...b!, quantity: 1 }], b!, 1), 'added afresh meanwhile: its own choices return').toEqual([a, b, c]);
  });

  it('keeps a product\'s price history 180 days, an hour apart, 300 points long, and 500 products', async () => {
    const hour = 36e5;
    const now = Date.now();
    const stored = stubBrowser({
      priceHistory: {
        ...Object.fromEntries(Array.from({ length: 520 }, (_, n) => [`p${n}`, []])),
        k: [point(now - 181 * 864e5), point(now - 3 * hour), point(now - hour / 2)],
        long: Array.from({ length: 310 }, (_, n) => point(now - (400 - n) * hour)),
      },
    });
    await recordHistory('p0', point(now));
    expect(await recordHistory('k', point(now)), 'an old point and one within the hour go').toEqual([point(now - 3 * hour), point(now)]);
    expect(await recordHistory('long', point(now))).toHaveLength(300);
    expect(await recordHistory('fresh', point(now))).toEqual([point(now)]);
    const kept = Object.keys(stored['priceHistory'] as object);
    expect(kept).toHaveLength(500);
    expect([kept[0], ...kept.slice(-4)]).toEqual(['p24', 'p0', 'k', 'long', 'fresh']);
  });
});
