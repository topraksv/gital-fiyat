import type { MatchResult, Reason } from '../matching/compare.ts';
import type { Identity } from '../identity/types.ts';
import type { ScoredOffer } from './types.ts';

/**
 * What the whole search decides after every listing was judged on its own (docs/MATCHING.md §5):
 *
 * 1. A listing priced far under the others is a part, an accessory or a fake: a 10,000 TL product is never sold
 *    for 5,000 TL. Within "Aynı", and within each option of "Benzer" when no "Aynı" is left, the cheapest few are hidden when they cost
 *    under half of the price a quarter of the way up the rest, or of the searched page's price when that is
 *    lower. Not a fixed share of the page price, because campaigns and inflated page prices put real offers at a
 *    third of it; not the median, because marketplace resellers ask twice the price (measured on the 2026-11-29
 *    run: LEGO 42197, Dior Sauvage, Philips OneBlade). They are at most a third of the prices, sit under the
 *    page's price, and are not cut out of a run of near-equal prices: a real campaign is a group of sellers.
 * 2. "Başka modeller" (the same brand's other models) appears only when the product itself was found in fewer
 *    than FEW_FOUND offers and its kind is crowded with OTHER_MODEL_CROWD or more; then its closest few.
 */

/** The share of the rest's lower quarter under which the cheapest are not real. */
const CHEAP_SHARE = 0.5;
/** Prices this close to the next one are one group of sellers: a cut never falls between them. */
const SAME_PRICE = 1.1;
const FEW_FOUND = 3;
const OTHER_MODEL_CROWD = 15;
export const OTHER_MODEL_LIMIT = 10;

const unit = (id: Identity): number | null => (id.price ? id.price / Math.max(1, id.packCount) : null);
const inFamily = (s: ScoredOffer): boolean => s.match.band === 'same' || s.match.band === 'near';

const lowerQuarter = (sorted: readonly number[]): number => sorted[Math.floor(sorted.length / 4)] as number;

/** The listings of one group whose price stands apart under the rest. */
export function cheapOutliers(group: readonly ScoredOffer[], page: number | null): ScoredOffer[] {
  const priced = group.filter((s) => unit(s.identity) !== null);
  const prices = [...priced.map((s) => unit(s.identity) as number), ...(page !== null ? [page] : [])].sort((a, b) => a - b);
  const most = Math.floor(prices.length / 3);
  let cut: number | null = null;
  for (let k = 1; k <= most; k++) {
    const top = prices[k - 1] as number;
    const rest = prices.slice(k);
    // The searched page's own price is real: what it sits among is not set apart.
    if (page !== null && top >= page) break;
    if ((prices[k] as number) <= SAME_PRICE * top) continue;
    if (rest.length >= 2 && top < CHEAP_SHARE * Math.min(lowerQuarter(rest), page ?? Number.POSITIVE_INFINITY)) cut = top;
  }
  return cut === null ? [] : priced.filter((s) => (unit(s.identity) as number) <= (cut as number));
}

/** The options that set a variant's price: another capacity or size costs another price, another colour hardly. */
const optionKey = (id: Identity): string => {
  const a = id.attributes;
  return [a.storageGb, a.ramGb, a.screenInch, a.dimensions, a.capacityKg, a.capacityLt, a.volumeMl, a.powerW, a.size, a.lengthCm, id.packCount, id.condition].join('|');
};

function tooCheap(reference: Identity, scored: readonly ScoredOffer[]): ScoredOffer[] {
  const item = scored.filter((s) => s.match.band === 'same');
  const same = cheapOutliers(item, unit(reference));
  // Options are priced apart even in one colour, so "Benzer" is judged only when its price is the one quoted.
  if (item.some((s) => !same.includes(s))) return same;
  const options = new Map<string, ScoredOffer[]>();
  for (const s of scored.filter((x) => x.match.band === 'near')) options.set(optionKey(s.identity), [...(options.get(optionKey(s.identity)) ?? []), s]);
  return [...same, ...[...options.values()].flatMap((group) => cheapOutliers(group, null))];
}

const hide = (match: MatchResult, why: string): MatchResult => {
  const reason: Reason = { code: 'relevance', text: why, tone: 'bad' };
  return { ...match, score: 0, band: 'unrelated', sameProduct: false, reasons: [reason, ...match.reasons] };
};

export function applyRelevance(reference: Identity, scored: readonly ScoredOffer[]): ScoredOffer[] {
  const out = new Map<ScoredOffer, MatchResult>();
  for (const s of tooCheap(reference, scored)) out.set(s, hide(s.match, 'Diğer satıcıların fiyatının çok altında: parça, aksesuar ya da sahte ilan'));
  const found = scored.filter((s) => inFamily(s) && !out.has(s)).length;
  const others = scored.filter((s) => s.match.band === 'weak');
  const shown = found < FEW_FOUND && others.length >= OTHER_MODEL_CROWD ? OTHER_MODEL_LIMIT : 0;
  const closest = [...others].sort((a, b) => (b.match.signals?.contentF1 ?? 0) - (a.match.signals?.contentF1 ?? 0));
  for (const s of closest.slice(shown)) out.set(s, hide(s.match, 'Aynı markanın başka modeli'));

  return scored.map((s) => {
    const match = out.get(s);
    return match ? { ...s, match } : s;
  });
}
