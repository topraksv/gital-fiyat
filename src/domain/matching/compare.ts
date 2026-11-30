import { stemTr } from '../dictionaries/descriptors.ts';
import { leadsWith } from '../identity/extract.ts';
import { phraseRegex } from '../text/normalize.ts';
import type { BrandInfo, Identity } from '../identity/types.ts';
import { compactCode, sameCode, sameModelNumber, withinOneEdit, type ContentMatch } from '../text/similarity.ts';
import type { Band } from './bands.ts';

/**
 * same         identical product and option
 * variant      same product, another option (color, size, capacity, warranty, condition)
 * rebrand      same physical product under another brand label
 * unconfirmed  the titles agree but nothing confirms the brand or model (generic products)
 * similar      a different product of the same kind
 * other-type   another kind of product or an accessory
 */
export type Relation = 'same' | 'variant' | 'rebrand' | 'unconfirmed' | 'similar' | 'other-type';

export interface Reason {
  readonly code: string;
  /** Turkish explanation shown to the owner. */
  readonly text: string;
  /** Similarity points added (negative = lost). */
  readonly delta?: number;
  /** good = supports the match, bad = speaks against it, info = neutral detail. */
  readonly tone: 'good' | 'bad' | 'info';
}

/** Differences the owner accepts (Ayarlar → Kabul ettiklerim): they are noted but cost nothing. */
export interface MatchOptions {
  readonly ignoreColor?: boolean;
  readonly ignoreSize?: boolean;
  readonly acceptImporter?: boolean;
  readonly acceptRefurbished?: boolean;
}

/** How the candidate relates to the searched product, for the pool-level relevance pass (offers/relevance.ts). */
export interface MatchSignals {
  /** Same kind of product: dictionary type, or the same head noun when a type is unknown. */
  readonly kind: 'same' | 'related' | 'different' | 'unknown';
  /** An accessory made for the searched kind of product ("Dyson V15 batarya"). */
  readonly accessoryFor: boolean;
  readonly contentRecall: number;
  readonly contentF1: number;
  /** Share of the searched product's model words found in the candidate (null: no model words). */
  readonly keyRecall: number | null;
  /** Candidate price / searched price, when both are known. */
  readonly priceRatio: number | null;
  readonly sameBrand: boolean;
}

export interface MatchResult {
  /** Similarity in percent (0-100): how well the candidate replaces the searched product. */
  readonly score: number;
  readonly band: Band;
  readonly relation: Relation;
  readonly sameProduct: boolean;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly reasons: readonly Reason[];
  readonly signals?: MatchSignals;
}

type HardIdentity =
  | { readonly kind: 'same'; readonly variantSame: boolean; readonly reason: Reason }
  | { readonly kind: 'conflict'; readonly reason: Reason }
  | { readonly kind: 'none' };

type TypeRelation = 'same' | 'related' | 'different' | 'unknown';
type BrandRelation = 'same' | 'different' | 'unknown';

interface BrandComparison {
  readonly rel: BrandRelation;
  /**
   * Both titles seem to name a brand and neither is written in the other, but at least one of them is
   * only a guess (an unknown first word). Enough to refuse a match on description alone.
   */
  readonly soft: boolean;
}

const good = (code: string, text: string, delta?: number): Reason => ({ code, text, delta, tone: 'good' });
const bad = (code: string, text: string, delta?: number): Reason => ({ code, text, delta, tone: 'bad' });
/**
 * Kind relation for relevance: dictionary types when both have one; otherwise the head nouns
 * ("temizleyici" ↔ "supurge" are different kinds even when neither is in the dictionary).
 */
export function kindRelation(a: Identity, b: Identity): MatchSignals['kind'] {
  const typed = typeRelation(a, b);
  // A group is wide ("small appliances" holds vacuums and blenders): two types are related only when
  // their names share a word ("Tencere" / "Tencere seti", "Dikey süpürge" / "Süpürge").
  if (typed === 'related') return sharesTypeWord(a, b) ? 'related' : 'different';
  if (typed !== 'unknown') return typed;
  const headOf = (id: Identity) => id.head;
  const typeHasHead = (typed: Identity, other: Identity) =>
    Boolean(typed.productType && other.head && typed.productType.terms.some((t) => t.split(' ').some((w) => stemTr(w) === other.head || w === other.head)));
  if (a.productType && !b.productType) return typeHasHead(a, b) ? 'same' : b.head ? 'different' : 'unknown';
  if (b.productType && !a.productType) return typeHasHead(b, a) ? 'same' : a.head ? 'different' : 'unknown';
  if (headOf(a) && headOf(b)) return headOf(a) === headOf(b) ? 'same' : 'different';
  return 'unknown';
}

/** Words every kind of machine, set or pet food has; they do not make two types alike ("Kedi maması" / "Köpek maması"). */
const GENERIC_TYPE_WORDS = new Set(['makinesi', 'makine', 'cihazi', 'cihaz', 'seti', 'set', 'aleti', 'takimi', 'urunu', 'elektrikli', 'mamasi', 'mama']);

function sharesTypeWord(a: Identity, b: Identity): boolean {
  // The head of each term (its last word that is not "seti" or "makinesi"): "Hava temizleyici" and "Hava
  // fritözü" share only a modifier.
  const heads = (id: Identity) =>
    new Set((id.productType?.terms ?? []).map((t) => t.split(' ').filter((w) => !GENERIC_TYPE_WORDS.has(w)).pop() ?? '').filter(Boolean).map(stemTr));
  const ha = heads(a);
  return [...heads(b)].some((w) => ha.has(w));
}

export function signalsOf(ref: Identity, cand: Identity, content: ContentMatch | null, keyRecall: number | null): MatchSignals {
  // An accessory made for this product names it: its kind ("… Dikey Süpürge Standı") or its model
  // ("Karchr Easyfix Sc2 … Mop Bezi").
  const accessoryFor =
    cand.isAccessory &&
    !ref.isAccessory &&
    Boolean(
      ref.productType?.terms.some((term) => phraseRegex(term, true).test(cand.normTitle)) ||
        (ref.head && cand.normTitle.includes(ref.head)) ||
        (keyRecall !== null && keyRecall >= 0.5),
    );
  return {
    kind: cand.isAccessory !== ref.isAccessory ? 'different' : kindRelation(ref, cand),
    accessoryFor,
    contentRecall: content?.recall ?? 0,
    contentF1: content?.f1 ?? 0,
    keyRecall,
    priceRatio: ref.price && cand.price ? cand.price / ref.price : null,
    sameBrand: brandRelation(ref, cand).rel === 'same',
  };
}

export function hardIdentity(a: Identity, b: Identity): HardIdentity {
  if (a.codes.gtin && a.codes.gtin === b.codes.gtin) {
    return { kind: 'same', variantSame: true, reason: good('gtin', 'Barkod aynı') };
  }
  if (a.codes.apple && b.codes.apple) {
    if (a.codes.apple.base === b.codes.apple.base) {
      return { kind: 'same', variantSame: true, reason: good('mpn', `Üretici kodu aynı (${a.codes.apple.base})`) };
    }
  }
  if (a.codes.ikea && a.codes.ikea === b.codes.ikea) {
    return { kind: 'same', variantSame: true, reason: good('ikea', 'IKEA ürün numarası aynı') };
  }
  for (const key of ['samsung', 'style'] as const) {
    const ca = a.codes[key];
    const cb = b.codes[key];
    if (!ca || !cb) continue;
    if (ca.base === cb.base) {
      const variantSame = !ca.variant || !cb.variant || ca.variant === cb.variant;
      return { kind: 'same', variantSame, reason: good('model-code', `Model kodu aynı (${ca.base})`) };
    }
    return { kind: 'conflict', reason: bad('model-code', `Model kodu farklı (${cb.base} ↔ ${ca.base})`) };
  }
  // Long codes. A code shared by both proves the product, unless each title also has a code the other
  // lacks (a platform code like Lenovo's "14AKP10" is shared by several models).
  // A long code may meet a shorter spelling on the other side ("50P7Lgtv" ↔ "50P7L", "856659000" ↔ "856659").
  const codesOf = (id: Identity) => [...new Set([...id.longCodes, ...id.digitTokens.filter((t) => t.length >= 5)])];
  const ca = codesOf(a);
  const cb = codesOf(b);
  const shared = ca.find((x) => cb.some((y) => (x.length >= 6 || y.length >= 6) && sameCode(x, y)));
  const onlyA = a.longCodes.filter((x) => !cb.some((y) => sameCode(x, y)));
  const onlyB = b.longCodes.filter((y) => !ca.some((x) => sameCode(x, y)));
  if (shared && !(onlyA.length && onlyB.length)) {
    return { kind: 'same', variantSame: true, reason: good('model-code', `Model kodu aynı (${shared.toUpperCase()})`) };
  }
  // "1290140-714" and "1290140-040": one article, two colors.
  const family =
    onlyA.map(codeFamily).find((f) => f && onlyB.some((y) => codeFamily(y) === f)) ??
    onlyA.map(compactCode).find((x) => x.length >= 10 && onlyB.some((y) => commonPrefix(x, compactCode(y)) >= 8))?.slice(0, 8);
  if (family && !shared) return { kind: 'same', variantSame: false, reason: good('model-code', `Aynı ürün kodu ailesi (${family.toUpperCase()})`) };
  return { kind: 'none' };
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** The article part of a code with a color or size suffix: "1290140-714" → "1290140", "bhd500/10" → "bhd500". */
function codeFamily(code: string): string | null {
  const cut = Math.max(code.lastIndexOf('-'), code.lastIndexOf('/'));
  if (cut <= 0) return null;
  const base = compactCode(code.slice(0, cut));
  return base.length >= 5 && (base.match(/\d/g)?.length ?? 0) >= 3 ? base : null;
}

export function typeRelation(a: Identity, b: Identity): TypeRelation {
  if (!a.productType || !b.productType) return 'unknown';
  if (a.productType.id === b.productType.id) return 'same';
  // A type guessed from a word with several meanings ("Organizer") does not contradict another one.
  if (a.typeWeak || b.typeWeak) return 'unknown';
  return a.productType.group === b.productType.group ? 'related' : 'different';
}

/** A verified brand written in the other title (anywhere when unambiguous, at the start otherwise). */
function mentions(norm: string, brand: BrandInfo): boolean {
  if (!brand.verified) return false;
  return leadsWith(norm, brand.name) || (brand.source !== 'title-confirmed' && phraseRegex(brand.name).test(norm));
}

export function brandRelation(a: Identity, b: Identity): BrandComparison {
  const same: BrandComparison = { rel: 'same', soft: false };
  const unknown: BrandComparison = { rel: 'unknown', soft: false };
  if (a.brand && b.brand && a.brand.name === b.brand.name) return same;
  if (a.brand && mentions(b.normTitle, a.brand)) return same;
  if (b.brand && mentions(a.normTitle, b.brand)) return same;
  if (!a.brand || !b.brand) return unknown;
  // A brand word found anywhere in the other title (a guessed brand may be a model or seller name), or
  // a typo ("Grunding" / "Grundig").
  if (phraseRegex(a.brand.name).test(b.normTitle) || phraseRegex(b.brand.name).test(a.normTitle)) return unknown;
  if (a.brand.name.length >= 5 && b.brand.name.length >= 5 && withinOneEdit(a.brand.name, b.brand.name)) return unknown;
  if (a.brand.verified && b.brand.verified) return { rel: 'different', soft: false };
  return { rel: 'unknown', soft: true };
}

/**
 * Two long codes of the same shape that differ ("MSM4B624" / "MSM4B674", "DST8050/20" / "DST8070/80")
 * name different models; codes that differ only in their last one or two characters are color or
 * size variants of one article ("981-001569" / "981-001563").
 */
export function codeDifference(a: Identity, b: Identity): 'model' | 'variant' | null {
  if (a.longCodes.some((x) => b.longCodes.some((y) => sameCode(x, y)))) return null;
  let result: 'model' | 'variant' | null = null;
  for (const x of a.longCodes) {
    for (const y of b.longCodes) {
      const cx = compactCode(x);
      const cy = compactCode(y);
      // Same shape: the same letters before the model number, or the same length and opening.
      const shaped = sameScheme(x, y) || (cx.length === cy.length && commonPrefix(cx, cy) >= 2);
      if (!shaped) continue;
      const dx = longestDigits(x);
      const dy = longestDigits(y);
      if (dx === dy) {
        result ??= 'variant';
        continue;
      }
      // Six or more digits that differ only at the end: a color or size code of one article.
      if (dx.length >= 6 && dx.length === dy.length && commonPrefix(dx, dy) >= dx.length - 2) result ??= 'variant';
      else return 'model';
    }
  }
  if (result) return result;
  // The same letters opening two codes, then another number: "ECAM22.110.B" / "ECAM220.50.BG".
  for (const x of a.longCodes.filter(isMakerCode)) {
    for (const y of b.longCodes.filter(isMakerCode)) {
      const [cx, cy] = [compactCode(x), compactCode(y)];
      const lx = /^[a-z]+/.exec(cx)?.[0];
      if (!lx || lx !== /^[a-z]+/.exec(cy)?.[0]) continue;
      const dx = /^\d+/.exec(cx.slice(lx.length))?.[0] ?? '';
      const dy = /^\d+/.exec(cy.slice(lx.length))?.[0] ?? '';
      if (dx.length < 3 || dy.length < 3 || dx === dy) continue;
      if (dx.length >= 6 && dx.length === dy.length && commonPrefix(dx, dy) >= dx.length - 2) result ??= 'variant';
      else if (!dx.startsWith(dy) && !dy.startsWith(dx)) return 'model';
    }
  }
  if (result) return result;
  // Two manufacturer codes (letters and digits) of different shapes that share nothing: two product
  // lines ("SMS4HVI33E" dishwasher, "MUM58359" kitchen machine), not one product with a seller code.
  const maker = (id: Identity) => id.longCodes.filter(isMakerCode);
  const ma = maker(a);
  const mb = maker(b);
  if (ma.length && mb.length && !ma.some((x) => mb.some((y) => sharesPiece(compactCode(x), compactCode(y))))) return 'model';
  return null;
}

/** A manufacturer's model code: letters and digits mixed, not a marketplace stock number ("TYC00123456") or a seller's "T-SHIRT-32908". */
const isMakerCode = (code: string): boolean => {
  const c = compactCode(code);
  return (
    /[a-z]/.test(c) && /\d/.test(c) && c.length >= 5 && c.length <= 14 && !/[a-z]{5,}/.test(c) && !/^(?:tyc|hbc|hbv|hb|mp|sku)\d/.test(c) && (c.match(/\d/g)?.length ?? 0) >= 2
  );
};

/** Two codes with the same opening or a common four-character piece may name one article ("NF0A2WAZ…" / "T92WAZ…"). */
function sharesPiece(x: string, y: string): boolean {
  if (commonPrefix(x, y) >= 4) return true;
  for (let i = 0; i + 4 <= x.length; i++) if (y.includes(x.slice(i, i + 4))) return true;
  return false;
}

function longestDigits(code: string): string {
  return (code.match(/\d+/g) ?? []).reduce((best, d) => (d.length > best.length ? d : best), '');
}

function sameScheme(x: string, y: string): boolean {
  if (x.length <= 5 && y.length <= 5) return true;
  const core = (t: string) => /([a-z]*)(\d{3,})/.exec(t);
  const cx = core(x);
  const cy = core(y);
  return Boolean(cx && cy && cx[1] === cy[1] && cx[2]?.length === cy[2]?.length) || sameModelNumber(x, y);
}
