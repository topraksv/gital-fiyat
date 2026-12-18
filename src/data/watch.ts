import { decide, extractIdentity, planBasket, quotable, type BasketLine, type ScoredOffer } from '../domain/index.ts';
import type { BasketItem, PricePoint, SavedOffer, TrackedItem } from './store.ts';

/**
 * Tracking: what to keep of a search, and what a later check means for the owner. Pure functions, used
 * by the panel (when an item is added or searched again) and the service worker (alarms).
 */

const whole = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "4.899 TL", "2.638,90 TL": kuruş are written with both digits or not at all ("2.638,9" reads as a typo). */
export const formatTl = (n: number): string => `${(Math.round(n * 100) % 100 === 0 ? whole : cents).format(n)} TL`;

/** "Hepsiburada · CaseOnn" or the source name. A seller row led to its store's page keeps the store's name apart. */
export const storeOf = (o: { readonly seller: string | null; readonly sourceName: string; readonly sourceKind?: string }): string =>
  !o.seller ? o.sourceName : o.sourceKind === 'store' ? `${o.sourceName} · ${o.seller}` : o.seller;

/** The offers worth re-checking: "Birebir aynı" ones first, "Neredeyse aynı" when there are none. */
export function offersToKeep(results: readonly ScoredOffer[], limit = 8): SavedOffer[] {
  return quotable(results).slice(0, limit).map((s) => ({
    id: s.offer.id,
    title: s.offer.title,
    url: s.offer.url,
    sourceId: s.offer.sourceId,
    store: storeOf(s.offer),
    price: s.offer.price,
    cost: s.netPrice,
    shipping: s.offer.shipping,
    inStock: s.offer.inStock,
  }));
}

/** The offer to open: one not out of stock first, then the cheapest. */
export const topOffer = (offers: readonly SavedOffer[]): SavedOffer | undefined =>
  [...offers].sort((a, b) => Number(a.inStock === false) - Number(b.inStock === false) || (a.cost ?? Infinity) - (b.cost ?? Infinity))[0];

export function bestOf(offers: readonly SavedOffer[]): { best: number | null; store: string | null } {
  const top = topOffer(offers);
  return top && top.cost !== null && top.inStock !== false ? { best: top.cost, store: top.store } : { best: null, store: null };
}

/** Applies fresh offers to a tracked item: new best price, history point, and what to tell the owner. */
export function applyOffers(item: TrackedItem, offers: readonly SavedOffer[], at: number, kind: 'light' | 'full'): { item: TrackedItem; notes: string[] } {
  const { best, store } = bestOf(offers);
  const notes: string[] = [];
  const before = item.best;
  if (best !== null && before !== null) {
    if (item.target !== null && best <= item.target && before > item.target) notes.push(`Hedef fiyata indi: ${formatTl(best)} (${store})`);
    else if (item.notifyDrop && best < before * 0.99) notes.push(`Fiyat düştü: ${formatTl(before)} → ${formatTl(best)} (${store})`);
    if (item.notifyStore && store && item.bestStore && store !== item.bestStore && best <= before) notes.push(`En ucuz mağaza değişti: ${store}`);
  }
  if (item.notifyStock) {
    const back = offers.filter((o) => o.inStock === true && item.offers.find((p) => p.id === o.id)?.inStock === false);
    if (back.length) notes.push(`Stoğa girdi: ${back[0]?.store}`);
  }
  const history: PricePoint[] = best !== null && store ? [...item.history, { at, best, store }].slice(-400) : [...item.history];
  return {
    item: {
      ...item,
      offers,
      best: best ?? item.best,
      bestStore: store ?? item.bestStore,
      history,
      lastLight: at,
      lastFull: kind === 'full' ? at : item.lastFull,
      lastNote: notes[0] ?? item.lastNote,
    },
    notes,
  };
}

/**
 * The saved offers a background search leaves standing: one of a source it could not read is read again on its
 * own page, so a store the search never reached neither drops out nor returns as a false drop.
 */
export const keptThroughSearch = (saved: readonly SavedOffer[], found: readonly SavedOffer[], unread: readonly string[]): SavedOffer[] =>
  saved.filter(
    // An offer followed from Akakçe is saved under its store but keeps its finder in the id ("akakce:pg-…").
    (o) => (unread.includes(o.sourceId) || unread.includes(o.id.split(':')[0]!)) && !found.some((f) => f.id === o.id || f.url === o.url),
  );

/** A store page read again: its price or its stock, or both. */
export function readAgain(
  offer: SavedOffer,
  page: { readonly price: number | null; readonly inStock: boolean | null; readonly title?: string | null; readonly brand?: string | null },
): SavedOffer {
  // A page that now shows another product or option (a redirect, a default variant) is not this offer's price,
  // as the search refuses it; the 6-hour search reads it again (ARCHITECTURE 16).
  if (page.title && decide(extractIdentity({ title: offer.title }), extractIdentity({ title: page.title, brand: page.brand })).group !== 'same') return offer;
  // A sold-out page often shows no price: its sold-out is read. Back in stock with no price would make the old price
  // a live one (a drop no page showed), so that waits for a read with a price (ARCHITECTURE 16).
  if (page.price === null) return page.inStock === false ? { ...offer, inStock: false } : offer;
  const everyone = page.price + (offer.shipping ?? 0);
  // A member price (Trendyol Plus, Akakçe's "Premium" row) is not on the page and is a price of its own, not a
  // discount off it: it stands until everyone's price falls under it, and the next search reads it again. A
  // guess from the page would ring a drop or a target that is not there.
  const member = offer.cost !== null && (offer.price === null || offer.cost < offer.price + (offer.shipping ?? 0));
  return { ...offer, price: page.price, cost: member ? Math.min(everyone, offer.cost as number) : everyone, inStock: page.inStock ?? offer.inStock };
}

/**
 * A check's results written into the list as it is stored now. An item tracked, removed or searched again while
 * the check ran stays as the panel left it, and so do the owner's target and switches.
 */
export function mergeChecked(stored: readonly TrackedItem[], loaded: readonly TrackedItem[], checked: readonly TrackedItem[]): TrackedItem[] {
  const byId = new Map(checked.map((i) => [i.id, i]));
  const read = new Map(loaded.map((i) => [i.id, i.lastLight]));
  return stored.map((i) => {
    const c = byId.get(i.id);
    if (!c || read.get(i.id) !== i.lastLight) return i;
    return { ...c, target: i.target, notifyDrop: i.notifyDrop, notifyStock: i.notifyStock, notifyStore: i.notifyStore };
  });
}

/** A basket as the planner reads it: each item's offers that are priced and not out of stock. */
export const basketLines = (items: readonly BasketItem[]): BasketLine[] =>
  items.map((item) => ({
    itemId: item.id,
    title: item.title,
    quantity: item.quantity,
    choices: item.offers.flatMap((o) =>
      o.cost !== null && o.inStock !== false
        ? [{ offerId: o.id, store: o.store, title: o.title, url: o.url, price: o.cost - (o.shipping ?? 0), shipping: o.shipping }]
        : [],
    ),
  }));

/**
 * The one line a basket check tells the owner (SPEC 8.5): its cheapest split moved more than 1%. Only when the same
 * items are priced before and after: one gone out of stock drops out of the total, which is not a cheaper basket,
 * and one out of stock for days must not mute the rest.
 */
export function basketNote(before: readonly BasketItem[], after: readonly BasketItem[]): string | null {
  const was = planBasket(basketLines(before));
  const now = planBasket(basketLines(after));
  if (String(was.missing) !== String(now.missing) || Math.abs(now.total - was.total) <= was.total * 0.01) return null;
  return `Sepet toplamı: ${formatTl(was.total)} → ${formatTl(now.total)}`;
}

/** A check's prices written into the basket as it is stored now: an item changed, added or removed meanwhile stays as the panel left it. */
export function mergeBasket(stored: readonly BasketItem[], loaded: readonly BasketItem[], checked: readonly BasketItem[]): BasketItem[] {
  const read = new Map(loaded.map((i) => [i.id, JSON.stringify(i.offers)]));
  const byId = new Map(checked.map((i) => [i.id, i]));
  return stored.map((i) => {
    const c = byId.get(i.id);
    return c && read.get(i.id) === JSON.stringify(i.offers) ? { ...i, offers: c.offers } : i;
  });
}
