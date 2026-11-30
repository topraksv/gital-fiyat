import { cleanTitle, extractIdentity } from '../identity/extract.ts';
import type { Identity } from '../identity/types.ts';
import { BAND_ORDER, bandFor } from '../matching/bands.ts';
import type { MatchOptions, MatchResult } from '../matching/compare.ts';
import { decide, nameShares } from '../matching/decide.ts';
import { normalizeText } from '../text/normalize.ts';
import type { Cost, Offer, ScoredOffer } from './types.ts';
import { applyRelevance } from './relevance.ts';

export interface PriceOptions {
  /** Membership programs the owner has ("Trendyol Plus", "Hepsiburada Premium", "Amazon Prime"). */
  readonly memberships?: readonly string[];
  /** @deprecated Use `memberships`. */
  readonly useMemberPrice?: boolean;
}

/** The owner's verdict on one pair ("Bu aynı ürün" / "Bu farklı ürün"), kept in the browser. */
export interface Feedback {
  /** feedbackKey of the searched title. */
  readonly ref: string;
  /** feedbackKey of the candidate title. */
  readonly cand: string;
  readonly verdict: 'same' | 'different';
}

export interface ScoreOptions extends PriceOptions {
  readonly match?: MatchOptions;
  readonly feedback?: readonly Feedback[];
}

/** A title as the owner's verdicts are stored: cleaned and folded, so small spelling changes still meet. */
export const feedbackKey = (title: string): string => normalizeText(cleanTitle(title).title);

/**
 * What the owner pays: the price everyone pays, or a membership price for a program the owner has,
 * plus shipping (unknown shipping counted as 0 and named in the notes).
 */
export function offerCost(offer: Offer, options: PriceOptions = {}): Cost | null {
  const programs = options.memberships ?? [];
  const member =
    offer.memberPrice !== null &&
    offer.memberProgram !== null &&
    (options.useMemberPrice || programs.some((p) => p.toLowerCase() === offer.memberProgram?.toLowerCase()))
      ? offer.memberPrice
      : null;
  const base = member !== null && (offer.price === null || member < offer.price) ? member : offer.price;
  if (base === null) return null;
  const notes: string[] = [];
  if (base === member) notes.push(`${offer.memberProgram} fiyatı`);
  if (offer.shipping === 0) notes.push('kargo bedava');
  else if (offer.shipping === null) notes.push('kargo bilinmiyor');
  else notes.push('kargo dahil');
  return { total: base + (offer.shipping ?? 0), price: base, shipping: offer.shipping, program: base === member ? offer.memberProgram : null, notes };
}

/** Kept for callers that only need the number. */
export function netPrice(offer: Offer, options: PriceOptions = {}): number | null {
  return offerCost(offer, options)?.total ?? null;
}

function applyFeedback(match: MatchResult, verdict: Feedback['verdict'] | undefined): MatchResult {
  if (verdict === 'same' && !(match.sameProduct && match.band === 'same')) {
    return {
      ...match,
      score: 100,
      band: 'same',
      relation: 'same',
      sameProduct: true,
      confidence: 'high',
      reasons: [{ code: 'feedback', text: 'Sen "aynı ürün" dedin', tone: 'good' }, ...match.reasons],
    };
  }
  if (verdict === 'different' && match.sameProduct) {
    const score = Math.min(match.score, 60);
    return {
      ...match,
      score,
      band: bandFor(score),
      relation: 'similar',
      sameProduct: false,
      reasons: [{ code: 'feedback', text: 'Sen "farklı ürün" dedin', tone: 'bad' }, ...match.reasons],
    };
  }
  return match;
}

/**
 * Identities by listing object. The panel scores every offer again on each update; a listing that did
 * not change (the same object) is not read again.
 */
const identities = new WeakMap<object, Identity>();
function identityOf(listing: Offer['listing']): Identity {
  let id = identities.get(listing);
  if (!id) {
    id = extractIdentity(listing);
    identities.set(listing, id);
  }
  return id;
}

/** Judges every offer on its own against the searched product, with the owner's accepted differences and verdicts. */
export function judgeOffers(reference: Identity, offers: readonly Offer[], options: ScoreOptions = {}): ScoredOffer[] {
  const refKey = feedbackKey(reference.title);
  const verdicts = new Map((options.feedback ?? []).filter((f) => f.ref === refKey).map((f) => [f.cand, f.verdict]));
  const shares = nameShares(reference, offers.map((o) => identityOf(o.listing)));
  const scored = offers.map((offer): ScoredOffer => {
    const identity: Identity = identityOf(offer.listing);
    const match = applyFeedback(decide(reference, identity, options.match, shares), verdicts.get(feedbackKey(offer.title)));
    const cost = offerCost(offer, options);
    return { offer, identity, match, cost, netPrice: cost?.total ?? null };
  });
  return scored;
}

/** Judges every offer, then lets the whole search decide what is shown (relevance.ts). */
export function scoreOffers(reference: Identity, offers: readonly Offer[], options: ScoreOptions = {}): ScoredOffer[] {
  const scored = judgeOffers(reference, offers, options);
  const refKey = feedbackKey(reference.title);
  // The owner's own verdicts are final; the pool decides only the rest.
  const judged = new Set(scored.filter((s) => (options.feedback ?? []).some((f) => f.ref === refKey && f.cand === feedbackKey(s.offer.title))));
  return applyRelevance(reference, scored).map((s, i) => (judged.has(scored[i] as ScoredOffer) ? (scored[i] as ScoredOffer) : s));
}

/**
 * The offers a price is quoted from, cheapest first: "Aynı" ones, and of those the ones that
 * state every option the searched product states when there are any (a listing that leaves out its colour may be
 * another colour). "Benzer" ones when the item itself was not found.
 */
export function quotable(ranked: readonly ScoredOffer[]): ScoredOffer[] {
  const same = ranked.filter((s) => s.match.band === 'same' && s.netPrice !== null);
  const sure = same.filter((s) => s.match.confidence === 'high');
  if (sure.length) return sure;
  if (same.length) return same;
  return ranked.filter((s) => s.match.band === 'near' && s.netPrice !== null);
}

/**
 * Orders offers band by band. Inside "same" the cheapest comes first; elsewhere the closest match,
 * then the cheapest. Offers without a price go last in their band.
 */
export function rankOffers(list: readonly ScoredOffer[]): ScoredOffer[] {
  const bandIndex = (s: ScoredOffer) => BAND_ORDER.indexOf(s.match.band);
  const price = (s: ScoredOffer) => s.netPrice ?? Number.POSITIVE_INFINITY;
  return [...list].sort((a, b) => {
    const band = bandIndex(a) - bandIndex(b);
    if (band !== 0) return band;
    if (a.match.band !== 'same') {
      const score = b.match.score - a.match.score;
      if (score !== 0) return score;
    }
    return price(a) - price(b);
  });
}

/** Removes repeated offers (same source and URL), keeping the first. */
export function dedupeOffers(offers: readonly Offer[]): Offer[] {
  const seen = new Set<string>();
  return offers.filter((o) => {
    if (seen.has(o.id)) return false;
    seen.add(o.id);
    return true;
  });
}
