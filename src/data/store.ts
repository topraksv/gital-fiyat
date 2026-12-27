import type { Feedback, ListingInput, SearchSnapshot } from '../domain/index.ts';

/**
 * Everything the extension keeps in the browser (chrome.storage.local). Nothing leaves the computer.
 */

/** The owner's verdict on one pair, with enough of both listings to become a test case. */
export interface FeedbackRecord extends Feedback {
  readonly refTitle: string;
  readonly candTitle: string;
  readonly candUrl: string;
  readonly candSource: string;
  readonly candPrice: number | null;
  readonly at: number;
}

export interface PricePoint {
  readonly at: number;
  /** Lowest "Birebir aynı" price the search found (what the owner pays). */
  readonly best: number;
  readonly store: string;
}

/** One offer of a tracked or basket item, enough to re-check its price without a search. */
export interface SavedOffer {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly sourceId: string;
  readonly store: string;
  readonly price: number | null;
  /** What the owner pays (membership price, shipping). */
  readonly cost: number | null;
  readonly shipping: number | null;
  readonly inStock: boolean | null;
}

export interface SavedRequest {
  readonly listing: ListingInput;
  readonly imageUrl?: string | null;
  readonly pageUrl?: string | null;
}

export interface TrackedItem {
  readonly id: string;
  readonly title: string;
  readonly request: SavedRequest;
  readonly offers: readonly SavedOffer[];
  readonly best: number | null;
  readonly bestStore: string | null;
  /** Notify when the best price is at or below this. */
  readonly target: number | null;
  /** Notify on any drop of the best price. */
  readonly notifyDrop: boolean;
  /** Notify when an out-of-stock offer comes back. */
  readonly notifyStock: boolean;
  /** Notify when the cheapest store changes. */
  readonly notifyStore: boolean;
  readonly history: readonly PricePoint[];
  readonly createdAt: number;
  readonly lastLight: number;
  readonly lastFull: number;
  readonly lastNote: string | null;
}

export interface BasketItem {
  readonly id: string;
  readonly title: string;
  readonly quantity: number;
  readonly request: SavedRequest;
  readonly offers: readonly SavedOffer[];
}

export interface HealthEntry {
  readonly at: number;
  readonly state: string;
  readonly count: number;
  /** Reader used ("json-ld", "none"…): "none" on a page that loaded means the page layout changed. */
  readonly method: string;
}

const KEYS = {
  feedback: 'feedback',
  history: 'priceHistory',
  tracked: 'tracked',
  basket: 'basket',
  health: 'sourceHealth',
} as const;

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    return ((await chrome.storage.local.get(key))[key] as T | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Changes a value as it is stored now: the panel's windows and the background check each hold a copy, and writing a
 * whole copy back would undo what another wrote meanwhile. The lock keeps two changes from reading the same value:
 * the worker and the panel are one origin, so they share one lock manager.
 */
function update<T>(key: string, change: (value: T) => T, empty: T): Promise<T> {
  return navigator.locks.request(key, async () => {
    // Not `read`: a failed read is an error here, since its empty fallback written back would drop everything kept.
    const next = change(((await chrome.storage.local.get(key))[key] as T | undefined) ?? empty);
    await chrome.storage.local.set({ [key]: next });
    return next;
  });
}

export const loadFeedback = (): Promise<FeedbackRecord[]> => read<FeedbackRecord[]>(KEYS.feedback, []);

const other = (ref: string, cand: string) => (f: FeedbackRecord) => !(f.ref === ref && f.cand === cand);
/** Saves a verdict; a newer verdict on the same pair replaces the older one. */
export const saveFeedback = (record: FeedbackRecord): Promise<FeedbackRecord[]> =>
  update<FeedbackRecord[]>(KEYS.feedback, (list) => [...list.filter(other(record.ref, record.cand)), record].slice(-2000), []);
export const removeFeedback = (ref: string, cand: string): Promise<FeedbackRecord[]> => update<FeedbackRecord[]>(KEYS.feedback, (list) => list.filter(other(ref, cand)), []);

export async function loadHistory(key: string): Promise<PricePoint[]> {
  return (await read<Record<string, PricePoint[]>>(KEYS.history, {}))[key] ?? [];
}

/** Adds a search result to a product's price history (kept 180 days, at most one point per hour). */
export async function recordHistory(key: string, point: PricePoint): Promise<PricePoint[]> {
  const since = Date.now() - 180 * 864e5;
  let next: PricePoint[] = [];
  await update<Record<string, PricePoint[]>>(KEYS.history, ({ [key]: old = [], ...rest }) => {
    next = [...old.filter((p) => p.at >= since && point.at - p.at > 36e5), point].slice(-300);
    return Object.fromEntries([...Object.entries(rest).slice(-499), [key, next]]);
  }, {});
  return next;
}

export const loadTracked = (): Promise<TrackedItem[]> => read<TrackedItem[]>(KEYS.tracked, []);
export const updateTracked = (change: (items: TrackedItem[]) => TrackedItem[]): Promise<TrackedItem[]> => update(KEYS.tracked, change, []);
export const loadBasket = (): Promise<BasketItem[]> => read<BasketItem[]>(KEYS.basket, []);
export const updateBasket = (change: (items: BasketItem[]) => BasketItem[]): Promise<BasketItem[]> => update(KEYS.basket, change, []);

export const loadHealth = (): Promise<Record<string, HealthEntry[]>> => read<Record<string, HealthEntry[]>>(KEYS.health, {});

/** Keeps the last 5 results per source. */
export const recordHealth = (entries: Readonly<Record<string, HealthEntry>>): Promise<Record<string, HealthEntry[]>> =>
  update<Record<string, HealthEntry[]>>(KEYS.health, (all) => {
    for (const [id, entry] of Object.entries(entries)) all[id] = [...(all[id] ?? []), entry].slice(-5);
    return all;
  }, {});

/**
 * Sources whose reader failed in each of the last 3 searches (the page loaded but nothing could be read)
 * while other sources found results: their page layout has probably changed.
 */
export function brokenSources(health: Readonly<Record<string, HealthEntry[]>>): string[] {
  return Object.entries(health)
    .filter(([, list]) => list.length >= 3 && list.slice(-3).every((e) => e.method === 'none' && e.state !== 'blocked' && e.state !== 'disabled'))
    .map(([id]) => id);
}

/** A finished search's sources as health entries: those that ran to an answer, for `recordHealth`. */
export function healthOf(s: SearchSnapshot): Record<string, HealthEntry> {
  const entries: Record<string, HealthEntry> = {};
  for (const src of s.sources) {
    if (src.state === 'disabled' || src.state === 'waiting' || src.state === 'running') continue;
    entries[src.id] = { at: s.startedAt, state: src.state, count: src.count, method: src.method || 'none' };
  }
  return entries;
}

/** An item taken off a stored list, back where it was with its own choices, in place of one added afresh meanwhile. */
export function putBack<T extends { readonly id: string }>(list: readonly T[], item: T, at: number): T[] {
  const others = list.filter((x) => x.id !== item.id);
  return [...others.slice(0, at), item, ...others.slice(at)];
}
