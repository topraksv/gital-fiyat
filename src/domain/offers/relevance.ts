import { bandFor } from '../matching/bands.ts';
import type { MatchResult, Reason } from '../matching/compare.ts';
import type { Identity } from '../identity/types.ts';
import type { ScoredOffer } from './types.ts';

/**
 * Pool-level relevance (docs/MATCHING.md §5).
 *
 * Comparison sites and shop search engines do not show every listing that shares a word with the query.
 * They decide which kind of product the query is about, keep listings of that kind, and judge the rest
 * against what this particular search returned, not against one fixed cutoff. Here:
 *
 * 1. Every candidate has a kind relation to the searched product: dictionary type, or the head noun
 *    of its title when no type is known.
 * 2. When the searched product's own kind is unknown, the kinds of its most similar candidates vote.
 * 3. The searched product's price is its page price, or the median of the same-product offers found.
 * 4. Each other candidate is
 *    relevant   the same kind at a comparable price (an alternative),
 *    partial    an accessory made for this product, the same kind at a very different price, a closely
 *               related kind that shares many words ("Az benzer"),
 *    irrelevant another kind, another product's accessory, or too little in common: hidden.
 * 5. Each group shows only its closest few: SIMILAR_LIMIT alternatives, PARTIAL_LIMIT partial ones.
 *
 * Same-product matches are left alone, except one priced under 30% of the searched product: that is
 * a part, an accessory or a wrong listing, never the product.
 */

/** "Benzer ürün" shows at most this many alternatives. */
export const SIMILAR_LIMIT = 20;
/** "Az benzer" shows at most this many. */
export const PARTIAL_LIMIT = 12;
/** A price within this ratio of the searched product's is comparable. */
const PRICE_BAND: readonly [number, number] = [0.4, 2.5];

type Level = 'relevant' | 'partial' | 'irrelevant';
interface Decision {
  readonly level: Level;
  readonly why: string;
}
const RELEVANT: Decision = { level: 'relevant', why: '' };

const kindOf = (id: Identity): string | null => id.productType?.id ?? (id.head ? `head:${id.head}` : null);
const bad = (text: string): Reason => ({ code: 'relevance', text, tone: 'bad' });
const f1 = (s: ScoredOffer): number => s.match.signals?.contentF1 ?? 0;
const closest = (a: ScoredOffer, b: ScoredOffer): number => b.match.score - a.match.score || f1(b) - f1(a);

function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/**
 * A same-product match priced under 30% of the searched product (per unit) is not that product: a cloth
 * set "for SC 2 EasyFix" at 969 TL next to the 7,000 TL machine. Comparison sites drop such outliers.
 * Without the page price, under 25% of the median of at least five other same-product offers.
 */
function tooCheap(reference: Identity, scored: readonly ScoredOffer[], s: ScoredOffer): boolean {
  const unit = (id: Identity): number | null => (id.price ? id.price / Math.max(1, id.packCount) : null);
  const price = unit(s.identity);
  if (price === null) return false;
  const page = unit(reference);
  if (page !== null) return price < 0.3 * page;
  // Without the page price the other offers decide; resellers inflate them, so ask for more of them and
  // a wider gap.
  const others = scored.filter((x) => x !== s && x.match.sameProduct).map((x) => unit(x.identity)).filter((p): p is number => p !== null);
  const pool = others.length >= 5 ? median(others) : null;
  return pool !== null && price < 0.25 * pool;
}

/** The kind the search is about when the searched product's own title does not say. */
function votedIntent(scored: readonly ScoredOffer[]): string | null {
  const top = [...scored].sort((a, b) => f1(b) - f1(a)).slice(0, 10);
  const votes = new Map<string, number>();
  for (const s of top) {
    const k = kindOf(s.identity);
    if (k) votes.set(k, (votes.get(k) ?? 0) + 1);
  }
  const [winner, count] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return winner && count >= 3 && count >= top.length * 0.4 ? winner : null;
}

export function applyRelevance(reference: Identity, scored: readonly ScoredOffer[]): ScoredOffer[] {
  const others = scored.filter((s) => (!s.match.sameProduct || tooCheap(reference, scored, s)) && s.match.signals);
  if (!others.length) return [...scored];

  const intent = kindOf(reference) ? null : votedIntent(scored);
  // Prices are compared per unit: a 46-pack and a 104-pack of one diaper are the same price class.
  const unit = (id: Identity): number | null => (id.price ? id.price / Math.max(1, id.packCount) : null);
  const refPrice =
    unit(reference) ?? median(scored.filter((s) => s.match.sameProduct).map((s) => unit(s.identity)).filter((p): p is number => p !== null));
  const bestF1 = Math.max(0.01, ...others.map(f1));
  const priceRatio = (s: ScoredOffer): number => {
    const price = unit(s.identity);
    return refPrice && price ? price / refPrice : 1;
  };
  const priceOk = (s: ScoredOffer): boolean => priceRatio(s) >= PRICE_BAND[0] && priceRatio(s) <= PRICE_BAND[1];

  const decide = (s: ScoredOffer): Decision => {
    const g = s.match.signals;
    if (!g) return RELEVANT;
    if (s.match.sameProduct) return { level: 'partial', why: 'Fiyatı aranan ürünün çok altında: daha küçük boy, parça ya da yanlış ilan olabilir' };
    if (g.accessoryFor) return { level: 'partial', why: 'Bu ürün için aksesuar ya da yedek parça' };
    if (s.identity.isAccessory && !reference.isAccessory) return { level: 'irrelevant', why: 'Başka bir ürünün aksesuarı' };
    const kind = intent && kindOf(s.identity) === intent ? 'same' : g.kind;
    switch (kind) {
      case 'same':
        if (priceOk(s)) return RELEVANT;
        return { level: 'partial', why: priceRatio(s) < 1 ? 'Çok daha ucuz: büyük olasılıkla parça, aksesuar ya da küçük boy' : 'Aynı cins ama çok daha pahalı: başka sınıf bir ürün' };
      case 'related':
        if (g.contentF1 >= 0.5 && priceOk(s)) return RELEVANT;
        if (g.contentF1 >= 0.35) return { level: 'partial', why: 'Yakın bir ürün türü' };
        return { level: 'irrelevant', why: 'Başka bir ürün türü; ortak yanı az' };
      case 'different':
        return { level: 'irrelevant', why: 'Başka cins bir ürün' };
      case 'unknown':
        if (g.contentF1 >= 0.5 && priceOk(s)) return RELEVANT;
        if (g.contentF1 >= 0.3 && g.contentF1 >= bestF1 * 0.5) return { level: 'partial', why: 'Ortak kelimeleri var ama cinsi belirsiz' };
        return { level: 'irrelevant', why: 'Aranan ürünle ortak yanı çok az' };
    }
  };

  // The band each candidate ends in, before the limits.
  const outcome = new Map<ScoredOffer, { match: MatchResult }>();
  for (const s of others) {
    const d = decide(s);
    if (d.level === 'relevant') continue;
    if (d.level === 'irrelevant') {
      outcome.set(s, { match: { ...s.match, score: 0, band: 'unrelated', reasons: [bad(d.why), ...s.match.reasons] } });
      continue;
    }
    const score = Math.max(1, Math.min(s.match.score, 44));
    outcome.set(s, { match: { ...s.match, score, band: bandFor(score), reasons: [bad(d.why), ...s.match.reasons] } });
  }
  const finalMatch = (s: ScoredOffer): MatchResult => outcome.get(s)?.match ?? s.match;

  // Each group keeps its closest few; the rest are too far to be worth showing.
  const limit = (band: 'similar' | 'weak', max: number, why: string) => {
    const group = others.filter((s) => finalMatch(s).band === band).sort((a, b) => closest({ ...a, match: finalMatch(a) }, { ...b, match: finalMatch(b) }));
    for (const s of group.slice(max)) {
      const m = finalMatch(s);
      outcome.set(s, { match: { ...m, score: 0, band: 'unrelated', reasons: [bad(why), ...m.reasons] } });
    }
  };
  limit('similar', SIMILAR_LIMIT, 'Daha yakın benzerler var');
  limit('weak', PARTIAL_LIMIT, 'Az benzerlerin daha uzakları');

  return scored.map((s) => {
    const o = outcome.get(s);
    return o ? { ...s, match: o.match } : s;
  });
}
