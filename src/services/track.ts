// The tracking check the service worker runs: a light check every 30 minutes, a full search every 6 hours
// (docs/ARCHITECTURE.md). It sends the full search to the offscreen document rather than importing
// services/search.ts, which would carry every reader into the worker's bundle.
import { loadSettings, membershipPrograms } from '../data/settings.ts';
import { loadBasket, loadFeedback, loadTracked, updateBasket, updateTracked, type BasketItem, type SavedOffer, type TrackedItem } from '../data/store.ts';
import { applyOffers, basketNote, keptThroughSearch, mergeBasket, mergeChecked, readAgain, topOffer } from '../data/watch.ts';
import { TIMEOUT_MS } from './fetcher.ts';
import type { CheckResult, FullSearchResult, Message, ParsedProduct } from './messages.ts';

const FULL_EVERY_MS = 6 * 36e5;

async function ensureOffscreen(): Promise<void> {
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Takip edilen ürünlerin mağaza sayfalarındaki fiyatı okumak',
    });
  } catch (e) {
    if (!/single offscreen|already/i.test(String(e))) throw e;
  }
}

const sendToOffscreen = <T>(message: Message): Promise<T> => chrome.runtime.sendMessage(message) as Promise<T>;

/**
 * Reads one store page in the offscreen document, or null when it gave nothing: unreachable, unparsed, or showing
 * another product. A Cimri offer, saved when Cimri was a source, is a search page.
 */
async function readPage(offer: SavedOffer): Promise<SavedOffer | null> {
  if (/\/arama\?/.test(offer.url)) return null;
  try {
    const res = await fetch(offer.url, { credentials: 'include', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return res.status === 404 ? { ...offer, inStock: false } : null;
    const parsed = await sendToOffscreen<ParsedProduct>({ type: 'parse-product', html: await res.text(), url: res.url });
    if (!parsed) return null;
    // readAgain hands the offer itself back when the page shows another product, or neither a price nor stock.
    const again = readAgain(offer, parsed);
    return again === offer ? null : again;
  } catch {
    return null;
  }
}

const lightCheck = async (offer: SavedOffer): Promise<SavedOffer> => (await readPage(offer)) ?? offer;

/**
 * A saved offer of a store the search could not read stays only when its own page is read now: one that neither
 * the search nor its page reads would otherwise hold its old price, and maybe `best`, through every search.
 */
const keptRead = async (offers: readonly SavedOffer[]): Promise<SavedOffer[]> =>
  (await Promise.all(offers.map(readPage))).filter((o): o is SavedOffer => o !== null);

let checking: Promise<CheckResult> | null = null;

/**
 * Re-checks every tracked item and notifies the owner of drops, target prices, stock and store changes; then the
 * basket, whose changed total is one notification (SPEC 8.5). A second call while one runs gets the same run.
 */
export function checkTracked(): Promise<CheckResult> {
  checking ??= (async () => {
    const items = await loadTracked();
    const basket = await loadBasket();
    if (!items.length && !basket.length) return { checked: 0, notes: [] };
    await ensureOffscreen();
    const settings = await loadSettings();
    const feedback = await loadFeedback();
    const notes: string[] = [];
    const next: TrackedItem[] = [];
    for (const item of items) {
      const now = Date.now();
      let offers: readonly SavedOffer[] = item.offers;
      let kind: 'light' | 'full' = 'light';
      if (now - item.lastFull >= FULL_EVERY_MS) {
        const full = await sendToOffscreen<FullSearchResult>({
          type: 'full-search',
          request: item.request,
          settings,
          options: { memberships: membershipPrograms(settings.memberships), match: settings.accept, feedback },
        });
        // A search that found nothing still ran: the saved offers are read again, and it waits 6 hours.
        if (full?.ok) {
          kind = 'full';
          offers = full.offers.length
            ? [...full.offers, ...(await keptRead(keptThroughSearch(item.offers, full.offers, full.unread)))]
            : await Promise.all(item.offers.map(lightCheck));
        }
      }
      if (kind === 'light') offers = await Promise.all(item.offers.map(lightCheck));
      const result = applyOffers(item, offers, now, kind);
      next.push(result.item);
      notes.push(...result.notes.map((note) => `${item.title}: ${note}`));
      // One notification an item: a second under one id clears the first. Every note reads a price or a stock
      // change, so the item has an offer to open.
      if (result.notes.length) notify(`track:${item.id}`, item.title, result.notes.join(' · '), topOffer(result.item.offers)!.url);
    }
    await updateTracked((stored) => mergeChecked(stored, items, next));
    // An offer a tracked item just read is not fetched a second time.
    const fresh = new Map(next.flatMap((i) => i.offers.map((o) => [o.id, o] as const)));
    const checkedBasket: BasketItem[] = [];
    for (const item of basket) checkedBasket.push({ ...item, offers: await Promise.all(item.offers.map((o) => fresh.get(o.id) ?? lightCheck(o))) });
    const note = basketNote(basket, checkedBasket);
    if (note) {
      notes.push(note);
      notify('basket', 'Sepet', note, null);
    }
    await updateBasket((stored) => mergeBasket(stored, basket, checkedBasket));
    await chrome.offscreen.closeDocument().catch(() => undefined);
    return { checked: items.length, notes };
  })().finally(() => {
    checking = null;
  });
  return checking;
}

function notify(key: string, title: string, note: string, url: string | null): void {
  const id = `${key}:${Date.now()}`;
  if (url) void chrome.storage.session.set({ [id]: url });
  void chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title: title.slice(0, 80),
    message: note,
    priority: 1,
  });
}

/** A clicked notification opens the offer it named, if it named one, and goes away. */
export async function openNotified(id: string): Promise<void> {
  const url = (await chrome.storage.session.get(id))[id] as string | undefined;
  if (url) void chrome.tabs.create({ url });
  void chrome.notifications.clear(id);
}
