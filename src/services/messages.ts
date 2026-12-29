import type { ListingInput, ScoreOptions } from '../domain/index.ts';
import type { Settings } from '../data/settings.ts';
import type { SavedOffer, SavedRequest } from '../data/store.ts';

export const PRODUCT_NAME = 'gital uygun fiyat';

/**
 * Work handed to the side panel:
 * - "listing": a product read by the page button or typed via the context menu;
 * - "active-tab": the toolbar icon was clicked: read the open page and search it if it is a product.
 */
export type PendingSearch =
  | {
      readonly kind: 'listing';
      readonly listing: ListingInput;
      readonly imageUrl: string | null;
      readonly pageUrl: string | null;
      readonly createdAt: number;
    }
  | { readonly kind: 'active-tab'; readonly createdAt: number };

export const PENDING_SEARCH_KEY = 'pendingSearch';
/** The last search, kept for the browser session so a reopened panel shows it again. */
export const LAST_SNAPSHOT_KEY = 'lastSnapshot';

export type Message =
  | { readonly type: 'start-search'; readonly listing: ListingInput; readonly imageUrl: string | null; readonly pageUrl: string }
  | { readonly type: 'read-product' }
  | { readonly type: 'read-active-product' }
  | { readonly type: 'fetch-via-tab'; readonly url: string; readonly waitMs: number }
  /** Service worker → offscreen document: read one store product page. */
  | { readonly type: 'parse-product'; readonly html: string; readonly url: string }
  /** Service worker → offscreen document: run a full search for a tracked item. */
  | { readonly type: 'full-search'; readonly request: SavedRequest; readonly settings: Settings; readonly options: ScoreOptions }
  /** Panel → service worker: check tracked items now. */
  | { readonly type: 'check-tracked-now' };

/** A content script speaks for its web page, and a compromised page can speak as it: it may only start a search. */
export const admitted = (type: unknown, from = '', extension: string) => type === 'start-search' || from.startsWith(extension);

export interface ParsedProduct {
  readonly price: number | null;
  readonly inStock: boolean | null;
  readonly title: string | null;
  readonly brand: string | null;
}

export interface FullSearchResult {
  readonly ok: boolean;
  readonly offers: readonly SavedOffer[];
  /** Sources the search could not read: switched off in the background, blocked or failed. */
  readonly unread: readonly string[];
  readonly error?: string;
}

export interface CheckResult {
  readonly checked: number;
  readonly notes: readonly string[];
  /** The check threw: its one note is the error, and nothing was checked. */
  readonly failed?: true;
}

/**
 * gital's web app asks for a search (docs/ARCHITECTURE.md "gital's web asks the extension"). Edge lets only
 * pages `externally_connectable` names send it; the handler admits gital's own path on that host. The path
 * is not a boundary: the host's other apps are the owner's, of the same origin.
 */
export const GITAL_WEB = 'https://topraksv.github.io/gital/';

type ExternalRequest = { readonly kind: 'ping' } | { readonly kind: 'search'; readonly pending: PendingSearch };

const TITLE_MAX = 300;
const URL_MAX = 2048;

/** What a message from a web page may ask, or null: anything not exactly gital's is ignored. */
export function externalRequest(message: unknown, senderUrl: string | undefined, now: number): ExternalRequest | null {
  if (!senderUrl?.startsWith(GITAL_WEB) || typeof message !== 'object' || message === null) return null;
  const { type, title, pageUrl, price } = message as Record<string, unknown>;
  if (type === 'gital-ping') return { kind: 'ping' };
  if (type !== 'gital-search' || typeof title !== 'string' || title.trim() === '' || title.length > TITLE_MAX) return null;
  const page = typeof pageUrl === 'string' && pageUrl.length <= URL_MAX && /^https:\/\//i.test(pageUrl) ? pageUrl : null;
  const known = typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : null;
  return { kind: 'search', pending: { kind: 'listing', listing: { title: title.trim(), price: known }, imageUrl: null, pageUrl: page, createdAt: now } };
}

export interface StartSearchResponse {
  readonly opened: boolean;
}

export interface ReadProductResponse {
  readonly listing: ListingInput | null;
  readonly imageUrl: string | null;
  readonly pageUrl: string;
}

export type FetchViaTabResponse =
  | { readonly ok: true; readonly html: string; readonly finalUrl: string; readonly title: string }
  | { readonly ok: false; readonly error: string };

/**
 * Page titles of bot-protection interstitials: Cloudflare ("Attention Required!", "Just a moment..."),
 * Hepsiburada ("Hepsiburada | Güvenlik"), Amazon ("Robot Check"). Product titles such as
 * "Güvenlik Kamerası" must not match.
 */
export const CHALLENGE_TITLE =
  /^\s*(?:attention required|just a moment|bir dakika|access denied)|\|\s*güvenlik\s*$|robot check|captcha/i;
