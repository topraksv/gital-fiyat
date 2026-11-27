import type { Identity, ListingInput } from '../identity/types.ts';
import type { MatchResult } from '../matching/compare.ts';

export type SourceKind = 'aggregator' | 'store';

/** One price for one listing, as read from a source. Prices are in TRY. */
export interface Offer {
  /** Stable key: source id + canonical URL. */
  readonly id: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly sourceKind: SourceKind;
  /** Store or marketplace seller shown by the source ("Trendyol · MASTERFONE"). */
  readonly seller: string | null;
  readonly title: string;
  readonly url: string;
  /** Price everyone pays (no membership). Null when only a member price is known. */
  readonly price: number | null;
  readonly memberPrice: number | null;
  /** "Trendyol Plus", "Hepsiburada Premium", "Amazon Prime". */
  readonly memberProgram: string | null;
  /** Null = unknown, 0 = free. */
  readonly shipping: number | null;
  readonly imageUrl: string | null;
  readonly inStock: boolean | null;
  readonly deliveryText: string | null;
  /** When the source last saw this price (ISO 8601), if it says. */
  readonly updatedAt: string | null;
  /** Set for aggregator summaries ("149 satıcı"): the offer points at the aggregator's product page. */
  readonly sellerCount: number | null;
  readonly listing: ListingInput;
  /** True once the price was read on the store's own product page. */
  readonly verified: boolean;
  /** Badges the store shows ("Son 10 Günün En Düşük Fiyatı", "Peşin Fiyatına 3 Taksit", "Resmi satıcı"). */
  readonly tags?: readonly string[];
}

/** What the owner pays for an offer. */
export interface Cost {
  readonly total: number;
  /** Price used: the public price, or a membership price of a program the owner has. */
  readonly price: number;
  readonly shipping: number | null;
  /** The membership program whose price was used. */
  readonly program: string | null;
  readonly notes: readonly string[];
}

export interface ScoredOffer {
  readonly offer: Offer;
  readonly identity: Identity;
  readonly match: MatchResult;
  readonly cost: Cost | null;
  /** What the owner pays (cost.total): the ranking price. */
  readonly netPrice: number | null;
  /** Same product but far cheaper than the others: shown with a warning, ranked last. */
  readonly suspicious: boolean;
}
