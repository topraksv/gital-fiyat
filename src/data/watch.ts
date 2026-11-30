import { quotable, type ScoredOffer } from '../domain/index.ts';
import type { PricePoint, SavedOffer, TrackedItem } from './store.ts';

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

export function bestOf(offers: readonly SavedOffer[]): { best: number | null; store: string | null } {
  const available = offers.filter((o) => o.cost !== null && o.inStock !== false);
  const top = [...available].sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0))[0];
  return { best: top?.cost ?? null, store: top?.store ?? null };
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
