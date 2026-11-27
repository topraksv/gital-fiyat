import { COLOR_FAMILY_LABEL } from '../dictionaries/colors.ts';
import { isDescriptor } from '../dictionaries/descriptors.ts';
import { MATERIAL_LABEL, MATERIAL_PARENT } from '../dictionaries/materials.ts';
import { DISCRIMINATORS } from '../dictionaries/phrases.ts';
import { leadsWith } from '../identity/extract.ts';
import { phraseRegex } from '../text/normalize.ts';
import type { BrandInfo, ColorInfo, Condition, Identity, Warranty } from '../identity/types.ts';
import { hashSimilarity } from '../image/fingerprint.ts';
import { isFluff, isTypeWord, stemTr } from '../dictionaries/descriptors.ts';
import {
  alignJoins,
  compactCode,
  contentSimilarity,
  contentWeightOf,
  keySimilarity,
  sameCode,
  sameModelNumber,
  sameWord,
  withinOneEdit,
  type ContentMatch,
  type KeyMatch,
} from '../text/similarity.ts';
import { bandFor, type Band } from './bands.ts';
import {
  ACCESSORY_CAP,
  DIFFERENT_IMAGE,
  DIFFERENT_PRODUCT_CAP,
  OFFER_PENALTY,
  OTHER_GROUP_CAP,
  SAME_EVIDENCE,
  SAME_IMAGE,
  SAME_PRODUCT_FLOOR,
  profileFor,
  type CategoryProfile,
  type KeySpec,
  type VariantField,
} from './profiles.ts';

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

/** Categories where an unstated warranty may hide an importer's (cheaper, different) offer. */
const WARRANTY_MATTERS = new Set(['phone', 'tablet', 'laptop', 'desktop', 'wearable', 'console', 'camera']);

/** Option fields whose absence on the candidate lowers confidence. */
const MUST_KNOW: readonly VariantField[] = ['color', 'storageGb', 'size', 'dimensions'];

const WARRANTY_LABEL: Readonly<Record<Warranty, string>> = {
  official: 'resmi distribütör',
  importer: 'ithalatçı',
  foreign: 'yurt dışı',
  none: 'garantisiz',
  unknown: 'belirtilmemiş',
};

const FIELD_LABEL: Readonly<Record<VariantField, string>> = {
  color: 'Renk',
  storageGb: 'Depolama',
  ramGb: 'RAM',
  screenInch: 'Ekran boyutu',
  dimensions: 'Ölçü',
  caseMm: 'Kasa boyutu',
  size: 'Beden/numara',
  volumeMl: 'Hacim',
  capacityLt: 'Hacim',
  capacityKg: 'Ağırlık/kapasite',
  lengthCm: 'Ölçü',
};

const SPEC_LABEL: Readonly<Record<string, string>> = {
  tel: 'telli', raf: 'raflı', kademe: 'kademeli', goz: 'gözlü', cekmece: 'çekmeceli', kapak: 'kapaklı', kapi: 'kapılı',
  kat: 'katlı', bolme: 'bölmeli', hazne: 'hazneli', sepet: 'sepetli', program: 'programlı', kisilik: 'kişilik',
  parca: 'parça', basamak: 'basamaklı', tekerlek: 'tekerlekli', kapsul: 'kapsül',
};

/** Weight of a shared product type and a shared brand in the full-title comparison (a model word weighs 2). */
const SHARED_WEIGHT = { type: 1.5, brand: 2 } as const;

const good = (code: string, text: string, delta?: number): Reason => ({ code, text, delta, tone: 'good' });
const bad = (code: string, text: string, delta?: number): Reason => ({ code, text, delta, tone: 'bad' });
const note = (code: string, text: string): Reason => ({ code, text, tone: 'info' });
const percent = (v: number): string => `%${Math.round(v * 100)}`;

interface Context {
  readonly ref: Identity;
  readonly cand: Identity;
  readonly profile: CategoryProfile;
  readonly typeRel: TypeRelation;
  readonly key: KeyMatch | null;
  readonly content: ContentMatch;
  readonly brand: BrandComparison;
  readonly image: number | null;
  readonly options: MatchOptions;
}

/**
 * Compares a candidate listing with the searched product.
 *
 * 1. A shared code (barcode, manufacturer or long model code) proves the same product.
 * 2. Anything that proves a different product ends the comparison: accessory, product type, model
 *    word or number, material, brand.
 * 3. Otherwise "same product" needs positive evidence from the titles: every model word of the
 *    searched product and half of its title, or — for products without a model name — most of both
 *    titles. A comparison site's own grouping lowers the bar.
 * 4. A different product gets a similarity from what it shares (type, words, price, specs, brand).
 */
export function compareIdentities(ref: Identity, cand: Identity, options: MatchOptions = {}): MatchResult {
  const result = compareCore(ref, cand, options);
  return { ...result, signals: signalsOf(ref, cand, lastContent, lastKeyRecall) };
}

/** The content comparison of the last compareCore call (set there, read right after it). */
let lastContent: ContentMatch | null = null;
let lastKeyRecall: number | null = null;

/**
 * Kind relation for relevance: dictionary types when both have one; otherwise the head nouns
 * ("temizleyici" ↔ "supurge" are different kinds even when neither is in the dictionary).
 */
function kindRelation(a: Identity, b: Identity): MatchSignals['kind'] {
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

/** Words every kind of machine or set has; they do not make two types alike. */
const GENERIC_TYPE_WORDS = new Set(['makinesi', 'makine', 'cihazi', 'cihaz', 'seti', 'set', 'aleti', 'takimi', 'urunu', 'elektrikli']);

function sharesTypeWord(a: Identity, b: Identity): boolean {
  // The head of each term (its last word that is not "seti" or "makinesi"): "Hava temizleyici" and "Hava
  // fritözü" share only a modifier.
  const heads = (id: Identity) =>
    new Set((id.productType?.terms ?? []).map((t) => t.split(' ').filter((w) => !GENERIC_TYPE_WORDS.has(w)).pop() ?? '').filter(Boolean).map(stemTr));
  const ha = heads(a);
  return [...heads(b)].some((w) => ha.has(w));
}

function signalsOf(ref: Identity, cand: Identity, content: ContentMatch | null, keyRecall: number | null): MatchSignals {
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

function compareCore(ref: Identity, cand: Identity, options: MatchOptions): MatchResult {
  const reasons: Reason[] = [];
  const category = ref.category && ref.category !== 'accessory' ? ref.category : (ref.category ?? cand.category);
  const profile = profileFor(category);

  const hard = hardIdentity(ref, cand);
  const typeRel = typeRelation(ref, cand);
  const brand = brandRelation(ref, cand);
  // Brands are compared on their own, so their words leave the title comparison: a brand the
  // dictionary does not know ("Form Outdoor" typed as free text) or a guessed one ("Geseus").
  // A guessed brand written in the other title under another brand is that title's model name
  // ("Flores 5'li Banyo Seti" ↔ "Primanova Flores…"): it stays a word to compare.
  const modelNamed = (b: BrandInfo | null, other: Identity) =>
    b?.source === 'probable' && brand.rel !== 'same' && phraseRegex(b.name).test(other.normTitle);
  const brandWords = new Set(
    [
      ...(modelNamed(ref.brand, cand) ? [] : [ref.brand]),
      ...(modelNamed(cand.brand, ref) ? [] : [cand.brand]),
    ]
      .filter((b) => b && (b.verified || b.source === 'probable'))
      .flatMap((b) => b?.name.split(' ') ?? []),
  );
  // When both are the same kind of product, the type words ("EDT", "Parfüm", "Kulaklık") say nothing
  // more; when one title names no type, its absence is not a difference either.
  const sameKind = typeRel === 'same';
  const dropTypes = sameKind || typeRel === 'unknown';
  // Only the words of the searched product's own type are dropped: in "Çöp Kovası + Deterjan Hazneli
  // Klozet Fırçası" the brush is part of the product.
  const typeWords = new Set([ref.productType, cand.productType].flatMap((p) => p?.terms.flatMap((term) => term.split(' ')) ?? []));
  const isOwnTypeWord = (t: string) => typeWords.has(t) || typeWords.has(stemTr(t));
  // Brand initials ("UA") are not words to compare either. Long codes count like feature-list words:
  // sellers often leave them out, and a shared one already proved the product.
  const initials = new Set(
    [ref.brand, cand.brand].flatMap((b) => (b && b.name.includes(' ') ? [b.name.split(/\s+/).filter((w) => w !== '&').map((w) => w[0]).join('')] : [])),
  );
  const without = (tokens: readonly string[]) =>
    tokens.filter((t) => !brandWords.has(t) && !initials.has(t) && !(dropTypes && isOwnTypeWord(t)));
  const [refWords, candWords] = alignJoins(without(ref.contentTokens), without(cand.contentTokens));
  // Agreement on the kind of product and the brand counts as shared words (their own words were set aside).
  const prior = (sameKind ? SHARED_WEIGHT.type : 0) + (brand.rel === 'same' ? SHARED_WEIGHT.brand : 0);
  const content = (lastContent = contentSimilarity(
    refWords,
    candWords,
    new Set([...ref.tailTokens, ...ref.longCodes]),
    new Set([...cand.tailTokens, ...cand.longCodes]),
    prior,
  ));
  // Model words are looked for anywhere in the other title (a seller without the brand writes "Pro Plan"
  // as plain words); its own model words count as extra.
  const [refKeys, candAll] = alignJoins(
    [...without(ref.keyTokens), ...(modelNamed(ref.brand, cand) && ref.brand ? [ref.brand.name] : [])],
    without(cand.contentTokens),
  );
  const key = keySimilarity(refKeys, candAll, without([...cand.keyTokens, ...cand.extraKeys]));
  lastKeyRecall = key?.recall ?? null;
  const image = hashSimilarity(ref.imageHash, cand.imageHash);
  const sameImage = image !== null && image >= SAME_IMAGE;
  const ctx: Context = { ref, cand, profile, typeRel, key, content, brand, image, options };

  // A filter "for AC0830" carries the purifier's code: only a barcode outweighs the accessory check.
  if (ref.isAccessory !== cand.isAccessory && !(hard.kind === 'same' && hard.reason.code === 'gtin')) {
    reasons.push(bad('accessory', cand.isAccessory ? 'Bu bir aksesuar ya da yedek parça' : 'Aranan bir aksesuar, bu değil'));
    return differentProduct(ctx, reasons, 'other-type', ACCESSORY_CAP);
  }
  if (hard.kind !== 'none') reasons.push(hard.reason);

  if (hard.kind !== 'same') {
    if (typeRel === 'different' && content.f1 < 0.5) {
      reasons.push(bad('type', `Ürün türü farklı (${cand.productType?.label} ↔ ${ref.productType?.label})`));
      return differentProduct(ctx, reasons, 'other-type', OTHER_GROUP_CAP);
    }
    if ((typeRel === 'related' || typeRel === 'different') && Math.min(content.recall, content.precision) < SAME_EVIDENCE.typeOverride) {
      reasons.push(bad('type', `Ürün türü farklı (${cand.productType?.label} ↔ ${ref.productType?.label})`));
      return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
    }
    if (hard.kind === 'conflict') return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);

    const conflict = modelConflict(ctx) ?? (profile.materials ? materialConflict(ref, cand) : null);
    if (conflict) {
      reasons.push(conflict);
      return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
    }
  }

  if (hard.kind === 'same') return sameProduct(ctx, reasons, { evidence: 'code', variantSame: hard.variantSame });

  if (brand.rel === 'different') {
    if (sameImage && content.recall >= 0.6) return sameProduct(ctx, reasons, { evidence: 'image', variantSame: true });
    reasons.push(bad('brand', `Marka farklı (${cand.brand?.display} ↔ ${ref.brand?.display})`));
    return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
  }

  // An aggregator's product page is chosen by this matcher too; a page of another kind of product
  // ("Sıcak Hava Fırçası" for "Hava Temizleyici") confirms nothing.
  if (cand.groupConfirmed && content.recall >= SAME_EVIDENCE.grouped && (key === null || key.recall >= 0.5) && kindRelation(ref, cand) !== 'different') {
    reasons.push(good('group', `${cand.groupConfirmed} aynı ürün sayfasında listeliyor`));
    return sameProduct(ctx, reasons, { evidence: 'group', variantSame: true });
  }

  if (key !== null) {
    // Everyday words read as the model name only because they follow the brand may be left out by a
    // seller who writes the model number ("Xiaomi S28D" for "Xiaomi Sound Pocket S28D"), unless the
    // candidate puts model words of its own there ("Ingenio Preference" for "Ingenio Exception").
    const soft = new Set(ref.softKeys);
    const numberMatched = refKeys.some((t) => /\d/.test(t) && !key.missing.includes(t));
    const ownModelWords = cand.keyTokens.some((t) => !/\d/.test(t) && !foundIn(t, ref.contentTokens));
    const softOnly = key.missing.length > 0 && key.missing.every((t) => soft.has(t)) && numberMatched && !ownModelWords;
    const allModel = key.recall >= 0.999 || (key.f1 >= 0.8 && key.recall >= 0.75) || softOnly;
    // A model number among two or more model words is strong; a single everyday word ("Sterilised",
    // "Ranforce") is weak and needs the brand not to contradict it.
    const strongModel = refKeys.length >= 2 && refKeys.some((t) => /\d/.test(t));
    const needed = strongModel ? SAME_EVIDENCE.withStrongModel : SAME_EVIDENCE.withModel;
    if (brand.soft && !strongModel && !sameImage) {
      reasons.push(bad('brand', `Marka farklı görünüyor (${cand.brand?.display} ↔ ${ref.brand?.display})`));
      return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
    }
    if ((allModel || (sameImage && key.recall >= 0.5)) && content.recall >= needed) {
      return sameProduct(ctx, reasons, { evidence: 'model', variantSame: true });
    }
    reasons.push(
      allModel
        ? bad('content', `Model adı geçiyor ama başlıkların çoğu farklı (${percent(content.recall)} ortak)`)
        : bad('key', describeKeyMismatch(key)),
    );
    return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
  }

  // No model name (a generic "sensörlü çöp kovası"): the whole titles must agree, and each title may not
  // add something of its own that the other lacks ("Somonlu Kısır" ↔ "Tavuklu Yavru").
  const g = brand.rel === 'same' ? SAME_EVIDENCE.genericSameBrand : SAME_EVIDENCE.generic;
  const priceFar = priceCloseness(ref.price, cand.price) === 0;
  const agrees = content.recall >= g.recall && content.precision >= g.precision;
  const own = (list: readonly string[], tail: readonly string[]) => contentWeightOf(list.filter((t) => !isFluff(t)), new Set(tail));
  const missingOwn = own(content.missing, ref.tailTokens);
  const extraOwn = own(content.extra, cand.tailTokens);
  const refOwn = own(without(ref.contentTokens).filter((t) => !isOwnTypeWord(t)), ref.tailTokens);
  // Both titles write something the other lacks: a lot on both sides, or (in a short title) half of
  // what the searched one says is missing while the candidate names something else ("Solid" ↔ "Ditsy").
  const bothAdd =
    Math.min(missingOwn, extraOwn) >= SAME_EVIDENCE.bothAdd || (missingOwn >= 0.5 * refOwn && missingOwn > 0 && extraOwn >= 1.4);
  const lineDiffers = [...content.missing, ...content.extra].find((t) => DISCRIMINATORS.has(t));
  const thin = contentWeightOf(without(ref.contentTokens).filter((t) => !isTypeWord(t)), new Set(ref.tailTokens)) < SAME_EVIDENCE.thinTitle;
  // A short generic title is confirmed by the brand, the photo, or a size written the same on both
  // ("Plaj Şemsiyesi Mavi-Beyaz 200 cm 8 Telli" twice).
  const confirmed = brand.rel === 'same' || sameImage || sharedMeasure(ref, cand);
  if (agrees && !bothAdd && !lineDiffers && !brand.soft && !priceFar && !(thin && !confirmed) && typeRel !== 'related' && typeRel !== 'different') {
    return sameProduct(ctx, reasons, { evidence: 'title', variantSame: true });
  }
  reasons.push(
    brand.soft
      ? bad('brand', `Marka farklı görünüyor (${cand.brand?.display} ↔ ${ref.brand?.display})`)
      : lineDiffers
        ? bad('model', `Model farklı (${titleCase([lineDiffers])} yalnız birinde)`)
        : agrees && bothAdd
          ? bad('content', `İki başlık da farklı özellik yazıyor (${content.missing.slice(0, 3).join(' ')} ↔ ${content.extra.slice(0, 3).join(' ')})`)
          : agrees && priceFar
            ? bad('price', 'Başlıklar benziyor ama fiyat 2 kattan fazla farklı')
            : agrees && thin
              ? bad('content', 'Başlık çok genel; marka ya da görsel doğrulamadan aynı ürün denemez')
              : bad('content', `Başlıklar yeterince örtüşmüyor (${percent(content.recall)} ortak)${missingText(content)}`),
  );
  return differentProduct(ctx, reasons, 'similar', DIFFERENT_PRODUCT_CAP);
}

/** A size, capacity or counted feature written on both and equal (none differing). */
function sharedMeasure(a: Identity, b: Identity): boolean {
  const pairs: [unknown, unknown][] = [
    [a.attributes.lengthCm, b.attributes.lengthCm],
    [a.attributes.dimensions, b.attributes.dimensions],
    [a.attributes.capacityLt, b.attributes.capacityLt],
    [a.attributes.volumeMl, b.attributes.volumeMl],
    [a.attributes.capacityKg, b.attributes.capacityKg],
    ...Object.entries(a.attributes.specs ?? {}).map(([k, v]) => [v, b.attributes.specs?.[k]] as [unknown, unknown]),
  ];
  const known = pairs.filter(([x, y]) => x !== undefined && y !== undefined);
  return known.length > 0 && known.every(([x, y]) => x === y);
}

function missingText(content: ContentMatch): string {
  const words = content.missing.slice(0, 4);
  return words.length ? `; eksik: ${words.join(' ')}` : '';
}

function hardIdentity(a: Identity, b: Identity): HardIdentity {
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

function typeRelation(a: Identity, b: Identity): TypeRelation {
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

function brandRelation(a: Identity, b: Identity): BrandComparison {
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

const titleCase = (words: readonly string[]): string =>
  words.length ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'yok';

/**
 * A short identifier or number that only one side has ("NC", "LV8", "S25", "2") names another model.
 * Long codes ("TYC0012345") are often seller stock codes, so they only lower the similarity.
 */
const isModelMarker = (t: string): boolean =>
  (/\d/.test(t) && t.length <= 4) || (t.length <= 3 && !isDescriptor(t) && !DISCRIMINATORS.has(t)) || t.length === 1;

const withParts = (tokens: readonly string[]): string[] => [...tokens, ...tokens.flatMap((t) => (/[-/]/.test(t) ? t.split(/[-/]+/) : []))];
const foundIn = (t: string, tokens: readonly string[]): boolean => withParts(tokens).some((u) => sameWord(t, u));

/**
 * Two long codes of the same shape that differ ("MSM4B624" / "MSM4B674", "DST8050/20" / "DST8070/80")
 * name different models; codes that differ only in their last one or two characters are color or
 * size variants of one article ("981-001569" / "981-001563").
 */
function codeDifference(a: Identity, b: Identity): 'model' | 'variant' | null {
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

function modelConflict(c: Context): Reason | null {
  const { ref: a, cand: b, profile } = c;
  if (codeDifference(a, b) === 'model') {
    return bad('model-code', `Model kodu farklı (${b.longCodes.join(' ').toUpperCase()} ↔ ${a.longCodes.join(' ').toUpperCase()})`);
  }
  if (profile.discriminators) {
    const missing = a.discriminators.filter((d) => !b.contentTokens.includes(d));
    const extra = b.discriminators.filter((d) => !a.contentTokens.includes(d));
    if (missing.length || extra.length) {
      return bad('model', `Model farklı (${titleCase(b.discriminators)} ↔ ${titleCase(a.discriminators)})`);
    }
  }
  if (a.digitTokens.length && b.digitTokens.length) {
    const shared = a.digitTokens.some((t) => foundIn(t, b.contentTokens)) || b.digitTokens.some((t) => foundIn(t, a.contentTokens));
    // Only numbers written the same way are compared: "17" with "18", "HD9650" with "HD9870", but not a
    // seller's "WO1111" with a store's "1698001-278".
    const comparable = a.digitTokens.some((x) => b.digitTokens.some((y) => sameScheme(x, y)));
    if (!shared && comparable) return bad('model-number', `Model numarası farklı (${b.digitTokens.join(' ')} ↔ ${a.digitTokens.join(' ')})`);
  }
  const markers = [
    ...b.keyTokens.filter((t) => isModelMarker(t) && !foundIn(t, a.contentTokens)).map((t) => `+${t.toUpperCase()}`),
    ...a.keyTokens.filter((t) => isModelMarker(t) && !foundIn(t, b.contentTokens)).map((t) => `−${t.toUpperCase()}`),
  ];
  if (markers.length) return bad('model-marker', `Model işareti farklı (${markers.join(' ')})`);
  // A model word the candidate adds inside the shared model name ("Qrevo Curv 2 Pro" for "Qrevo 2 Pro").
  const shared = b.keyTokens.map((t) => foundIn(t, a.keyTokens));
  const firstShared = shared.indexOf(true);
  const lastShared = shared.lastIndexOf(true);
  const inside = b.keyTokens.filter(
    (t, i) => i > firstShared && i < lastShared && !shared[i] && t.length >= 3 && !/\d/.test(t) && !DISCRIMINATORS.has(t) && !foundIn(t, a.contentTokens),
  );
  if (firstShared >= 0 && inside.length) return bad('model-extra', `Model adında fazladan: ${titleCase(inside)}`);

  for (const spec of profile.keySpecs) {
    const conflict = keySpecConflict(a, b, spec);
    if (conflict) return conflict;
  }
  return null;
}

/** Two model numbers of the same shape: both short (≤5), or the same letters before the same count of digits. */
function sameScheme(x: string, y: string): boolean {
  if (x.length <= 5 && y.length <= 5) return true;
  const core = (t: string) => /([a-z]*)(\d{3,})/.exec(t);
  const cx = core(x);
  const cy = core(y);
  return Boolean(cx && cy && cx[1] === cy[1] && cx[2]?.length === cy[2]?.length) || sameModelNumber(x, y);
}

function materialConflict(a: Identity, b: Identity): Reason | null {
  const ma = a.attributes.materials;
  const mb = b.attributes.materials;
  if (!ma?.length || !mb?.length) return null;
  const closure = (list: readonly string[]) => new Set(list.flatMap((m) => [m, MATERIAL_PARENT[m]].filter((x): x is string => Boolean(x))));
  const ca = closure(ma);
  if ([...closure(mb)].some((m) => ca.has(m))) return null;
  const label = (list: readonly string[]) => list.map((m) => MATERIAL_LABEL[m] ?? m).join(', ');
  return bad('material', `Malzeme farklı (${label(mb)} ↔ ${label(ma)})`);
}

function keySpecConflict(a: Identity, b: Identity, spec: KeySpec): Reason | null {
  const va = a.attributes[spec];
  const vb = b.attributes[spec];
  if (va === undefined || vb === undefined || va === vb) return null;
  if (spec === 'gender') {
    if (va === vb || va === 'unisex' || vb === 'unisex') return null;
    return bad('gender', 'Cinsiyet farklı');
  }
  // Sellers round screen sizes ("13" for 13.6").
  if (typeof va === 'number' && typeof vb === 'number' && Math.abs(va - vb) <= (spec === 'screenInch' ? 0.6 : 0.15)) return null;
  const label = spec === 'screenInch' ? 'Ekran boyutu' : spec === 'size' ? 'Beden' : 'Kapasite';
  return bad(spec, `${label} farklı (${vb} ↔ ${va})`);
}

function describeKeyMismatch(key: KeyMatch): string {
  if (key.recall === 0) return 'Model adı ortak değil';
  if (key.missing.length) return `Model adında eksik: ${key.missing.join(' ')}`;
  return `Model adı benzemiyor (${percent(key.f1)})`;
}

type OptionState = { state: 'equal' | 'alias' | 'differs' | 'unknown'; text: string };

function compareOption(field: VariantField, ref: Identity, cand: Identity): OptionState {
  if (field === 'color') return compareColor(ref.color, cand.color, cand.imageColor);
  const va = ref.attributes[field];
  const vb = cand.attributes[field];
  const label = FIELD_LABEL[field];
  if (va === undefined) return { state: 'equal', text: '' };
  if (vb === undefined) return { state: 'unknown', text: `${label} belirtilmemiş` };
  const equal =
    typeof va === 'number' && typeof vb === 'number' ? Math.abs(va - vb) <= (field === 'screenInch' ? 0.15 : 0) : va === vb;
  if (equal) return { state: 'equal', text: '' };
  return { state: 'differs', text: `${label} farklı (${formatValue(field, vb)} ↔ ${formatValue(field, va)})` };
}

function formatValue(field: VariantField, v: string | number): string {
  if (field === 'storageGb' || field === 'ramGb') {
    const n = Number(v);
    return n >= 1024 && n % 1024 === 0 ? `${n / 1024} TB` : `${n} GB`;
  }
  if (field === 'screenInch') return `${v}"`;
  if (field === 'caseMm') return `${v} mm`;
  if (field === 'volumeMl') return `${v} ml`;
  if (field === 'capacityLt') return `${v} L`;
  if (field === 'capacityKg') return `${v} kg`;
  if (field === 'dimensions') return `${v} cm`;
  return String(v);
}

const familyLabel = (family: string): string =>
  family
    .split('+')
    .map((f) => COLOR_FAMILY_LABEL[f] ?? f)
    .join('-');
const colorLabel = (c: ColorInfo): string => (c.family ? familyLabel(c.family) : c.raw);

function compareColor(ref: ColorInfo | null, cand: ColorInfo | null, candImage: string | null): OptionState {
  if (!ref) return { state: 'equal', text: '' };
  if (!cand) {
    if (candImage && ref.family) {
      return candImage === ref.family
        ? { state: 'alias', text: `Renk görselden doğrulandı (${familyLabel(candImage)})` }
        : { state: 'differs', text: `Görseldeki renk farklı (${familyLabel(candImage)} ↔ ${colorLabel(ref)})` };
    }
    return { state: 'unknown', text: 'Renk belirtilmemiş' };
  }
  if (ref.raw === cand.raw) return { state: 'equal', text: '' };
  if (ref.family && cand.family) {
    if (ref.family === cand.family) return { state: 'alias', text: `Renk adı farklı, aynı renk (${cand.raw} ↔ ${ref.raw})` };
    return { state: 'differs', text: `Renk farklı (${colorLabel(cand)} ↔ ${colorLabel(ref)})` };
  }
  return { state: 'unknown', text: `Renk adı tanınmadı (${cand.raw} ↔ ${ref.raw})` };
}

function colorFamilyOf(id: Identity): string | null {
  return id.color?.family ?? id.imageColor ?? null;
}

function warrantyPenalty(ref: Warranty, cand: Warranty): { points: number; text: string } | null {
  if (ref === 'unknown' || cand === 'unknown' || ref === cand) return null;
  const text = `Garanti farklı (${WARRANTY_LABEL[cand]} ↔ ${WARRANTY_LABEL[ref]})`;
  if (ref === 'none' || cand === 'none') return { points: OFFER_PENALTY.warrantyNone, text };
  if (ref === 'foreign' || cand === 'foreign') return { points: OFFER_PENALTY.warrantyForeign, text };
  return { points: OFFER_PENALTY.warrantyImporter, text };
}

function conditionPenalty(ref: Condition, cand: Condition): { points: number; text: string } | null {
  if (ref === cand) return null;
  switch (cand) {
    case 'refurbished':
      return { points: OFFER_PENALTY.refurbished, text: 'Yenilenmiş ürün' };
    case 'display':
      return { points: OFFER_PENALTY.display, text: 'Teşhir / outlet ürünü' };
    case 'used':
      return { points: OFFER_PENALTY.used, text: 'İkinci el ürün' };
    case 'new':
      return { points: OFFER_PENALTY.betterCondition, text: 'Sıfır ürün (aranan sıfır değil)' };
  }
}

/** What made the offer the same product: a code, a comparison site's grouping, the model name, the whole title, the photo. */
type Evidence = 'code' | 'group' | 'model' | 'title' | 'image';

function sameProduct(c: Context, reasons: Reason[], o: { readonly evidence: Evidence; readonly variantSame: boolean }): MatchResult {
  const { ref, cand, profile, key, content, brand, image } = c;
  let penalty = 0;
  let unknown = 0;
  let optionDiff = false;
  let unconfirmed = false;
  const lose = (code: string, text: string, points: number) => {
    penalty += points;
    reasons.push(bad(code, text, -points));
  };

  if (o.evidence === 'model' && key) reasons.unshift(good('key', `Model adı eşleşiyor: ${ref.keyTokens.join(' ')}`));
  if (o.evidence === 'title') reasons.unshift(good('content', `Başlıkların ${percent(content.recall)}'i ortak`));
  if (o.evidence !== 'code' && image !== null && image >= SAME_IMAGE) reasons.push(good('image', 'Ürün görseli aynı'));
  if (c.typeRel === 'same' && ref.productType) reasons.push(good('type', `Tür aynı: ${ref.productType.label}`));
  if (brand.rel === 'same' && ref.brand) reasons.push(good('brand', `Marka aynı: ${ref.brand.display}`));
  if (brand.rel === 'different') lose('rebrand', `Başka marka etiketiyle satılıyor (${cand.brand?.display ?? '?'})`, OFFER_PENALTY.rebrand);

  if (o.evidence === 'title') {
    const v = SAME_EVIDENCE.verbatim;
    const thin = contentWeightOf(ref.contentTokens.filter((t) => !isTypeWord(t)), new Set(ref.tailTokens)) < SAME_EVIDENCE.thinTitle;
    const verbatim = content.recall >= v.recall && content.precision >= v.precision && !thin;
    const sameImage = image !== null && image >= SAME_IMAGE;
    if (thin && !sameImage) {
      // "Form Outdoor Plaj Şemsiyesi": brand and type only; the brand may sell several of them.
      unconfirmed = true;
      lose('unconfirmed', 'Başlık yalnız marka ve türü söylüyor; model doğrulanamadı', OFFER_PENALTY.unconfirmedModel);
    } else if (brand.rel !== 'same' && !verbatim && !sameImage) {
      unconfirmed = true;
      lose('unconfirmed', 'Model adı yok ve marka doğrulanamadı; başlıklar benziyor', OFFER_PENALTY.unconfirmedModel);
    } else if (content.recall < v.recall && !sameImage) {
      // Words of the searched title are missing (a candidate that only says more is not penalized).
      const words = content.missing.slice(0, 4).join(' ');
      lose('partly', `Aranan ürünün bazı özellikleri yazmıyor${words ? ` (${words})` : ''}`, OFFER_PENALTY.partlyDescribed);
    }
    if (image !== null && image < DIFFERENT_IMAGE) {
      unconfirmed = true;
      lose('image', 'Ürün görseli farklı', OFFER_PENALTY.imageDiffers);
    }
  }

  const { options } = c;
  const accepted = (field: VariantField) => (field === 'color' && options.ignoreColor) || (field === 'size' && options.ignoreSize);
  for (const [field, points] of Object.entries(profile.variantPenalty) as [VariantField, number][]) {
    const cmp = compareOption(field, ref, cand);
    if (cmp.state === 'differs') {
      optionDiff = true;
      if (accepted(field)) reasons.push(note(`${field}-accepted`, `${cmp.text}: önemsemiyorsun`));
      else lose(field, cmp.text, points);
    } else if (cmp.state === 'unknown') {
      if (MUST_KNOW.includes(field)) unknown++;
      // A listing that does not write the color may be another color: not "Birebir aynı".
      if (field === 'color' && !accepted('color')) lose('color-unknown', 'Renk yazmıyor; başka renk olabilir', OFFER_PENALTY.unstated);
      else reasons.push(note(`${field}-unknown`, cmp.text));
    } else if (cmp.state === 'alias') {
      reasons.push(good(`${field}-alias`, cmp.text));
    }
  }
  // "Bella Kısa Midi" ↔ "Bella Midi": a size or cut word only one model name has.
  const cutA = new Set(ref.cutWords);
  const cutB = new Set(cand.cutWords);
  const cutDiff = [...cutA].filter((w) => !cutB.has(w)).concat([...cutB].filter((w) => !cutA.has(w)));
  if (cutDiff.length && !options.ignoreSize) {
    optionDiff = true;
    lose('cut', `Boy/kesim farklı (${cutDiff.join(', ')} yalnız birinde)`, OFFER_PENALTY.cutDiffers);
  }
  // The searched title names a series ("Philips PerfectCare Ütü"); the candidate one model of it.
  if ((o.evidence === 'model' || o.evidence === 'title') && !ref.digitTokens.length && !ref.longCodes.length && !ref.codes.apple && !ref.codes.samsung) {
    const specific = [...cand.digitTokens, ...cand.longCodes].find((t) => !ref.contentTokens.includes(t));
    if (specific && !unconfirmed) {
      unconfirmed = true;
      lose('specific', `Aday belirli bir modeli yazıyor (${specific.toUpperCase()}); aranan başlık modeli söylemiyor`, OFFER_PENALTY.unconfirmedModel);
    }
  }
  for (const [noun, value] of Object.entries(ref.attributes.specs ?? {})) {
    const other = cand.attributes.specs?.[noun];
    if (other === undefined || other === value) continue;
    optionDiff = true;
    lose('spec', `Özellik farklı (${other} ${SPEC_LABEL[noun] ?? noun} ↔ ${value} ${SPEC_LABEL[noun] ?? noun})`, OFFER_PENALTY.specDiffers);
  }
  if (Boolean(ref.attributes.refill) !== Boolean(cand.attributes.refill)) {
    lose('refill', cand.attributes.refill ? 'Yedek dolum paketi' : 'Aranan yedek dolum paketi, bu değil', OFFER_PENALTY.refill);
  }
  const appleVariant = Boolean(ref.codes.apple && cand.codes.apple && ref.codes.apple.base !== cand.codes.apple.base);
  const variantCode = !o.variantSame || appleVariant || codeDifference(ref, cand) === 'variant';
  if (variantCode && !optionDiff) lose('variant-code', 'Varyant kodu farklı (renk ya da kapasite olabilir)', 8);

  const warranty = warrantyPenalty(ref.warranty, cand.warranty);
  const importerOk = options.acceptImporter && warranty && cand.warranty === 'importer';
  if (warranty && !importerOk) lose('warranty', warranty.text, warranty.points);
  else if (warranty) reasons.push(note('warranty-accepted', `${warranty.text}: kabul ediyorsun`));
  else if (ref.warranty !== 'unknown' && cand.warranty === 'unknown') {
    unknown++;
    // Importer listings say so (it is why they are cheaper); an unstated warranty is mostly the official
    // one, so it is a warning (the card shows "Garanti yazmıyor" in electronics), not a penalty.
    reasons.push(note('warranty-unknown', WARRANTY_MATTERS.has(ref.category ?? '') ? 'Garanti türü yazmıyor; ilan sayfasında kontrol et' : 'Garanti türü belirtilmemiş'));
  }
  const condition = conditionPenalty(ref.condition, cand.condition);
  if (condition && options.acceptRefurbished && cand.condition === 'refurbished') reasons.push(note('condition-accepted', `${condition.text}: kabul ediyorsun`));
  else if (condition) lose('condition', condition.text, condition.points);
  if (ref.packCount !== cand.packCount) {
    lose('pack', `Paket adedi farklı (${cand.packCount} ↔ ${ref.packCount})`, OFFER_PENALTY.packDiffers);
  }

  const score = penalty === 0 ? 100 : Math.max(SAME_PRODUCT_FLOOR, 100 - penalty);
  const relation: Relation =
    brand.rel === 'different' ? 'rebrand' : unconfirmed ? 'unconfirmed' : penalty === 0 ? 'same' : 'variant';
  const strong = o.evidence === 'code' || o.evidence === 'group' || (key !== null && key.f1 >= 0.95 && content.recall >= 0.7);
  const confidence = unconfirmed || unknown > 1 ? 'low' : strong && unknown === 0 ? 'high' : 'medium';
  return { score, band: bandFor(score), relation, sameProduct: true, confidence, reasons };
}

function priceCloseness(a: number | null, b: number | null): number | null {
  if (!a || !b) return null;
  return Math.max(0, 1 - Math.abs(Math.log(a / b)) / Math.LN2);
}

/** Closeness of shared numeric options (capacity, size, screen, dimensions), 0-1; null if none. */
function specCloseness(a: Identity, b: Identity): number | null {
  const pairs: [number, number][] = [];
  for (const f of ['storageGb', 'ramGb', 'screenInch', 'capacityKg', 'capacityLt', 'volumeMl', 'powerW', 'caseMm'] as const) {
    const va = a.attributes[f];
    const vb = b.attributes[f];
    if (typeof va === 'number' && typeof vb === 'number') pairs.push([va, vb]);
  }
  const da = a.attributes.dimensions?.split('x').map(Number);
  const db = b.attributes.dimensions?.split('x').map(Number);
  if (da && db && da.length === db.length) da.forEach((v, i) => pairs.push([v, db[i] ?? v]));
  if (!pairs.length) return null;
  return pairs.reduce((s, [x, y]) => s + Math.min(x, y) / Math.max(x, y), 0) / pairs.length;
}

function materialCloseness(a: Identity, b: Identity): number | null {
  const ma = a.attributes.materials;
  const mb = b.attributes.materials;
  if (!ma?.length || !mb?.length) return null;
  return materialConflict(a, b) ? 0 : 1;
}

/**
 * Similarity of two different products, as a weighted average of what they share. Weights: kind of
 * product 0.26, title words 0.24, price range 0.16, numeric options 0.1, brand 0.1, color 0.07,
 * material 0.07. Missing signals are left out of the average, and the result is pulled toward the
 * middle by how much was known (one shared signal cannot make a 74% match). A product at more than
 * twice or less than half the price is not an alternative: it stays under "Benzer ürün".
 */
function differentProduct(c: Context, reasons: Reason[], relation: 'similar' | 'other-type', cap: number): MatchResult {
  const { ref, cand, typeRel, content, brand } = c;
  // An accessory made for the searched kind of product ("şemsiye kazığı" for an umbrella) is related.
  const forThisProduct =
    cand.isAccessory && !ref.isAccessory && Boolean(ref.productType?.terms.some((term) => phraseRegex(term, true).test(cand.normTitle)));
  const typeValue =
    relation === 'other-type' ? (forThisProduct ? 0.3 : 0) : { same: 1, related: 0.5, unknown: 0.4, different: 0 }[typeRel];
  const refColor = colorFamilyOf(ref);
  const candColor = colorFamilyOf(cand);
  const price = priceCloseness(ref.price, cand.price);
  const parts: [number | null, number][] = [
    [typeValue, 0.26],
    [content.f1, 0.24],
    [price, 0.16],
    [specCloseness(ref, cand), 0.1],
    [brand.rel === 'unknown' && !brand.soft ? null : brand.rel === 'same' ? 1 : 0, 0.1],
    [refColor && candColor ? (refColor === candColor ? 1 : 0) : null, 0.07],
    [materialCloseness(ref, cand), 0.07],
  ];
  const present = parts.filter((p): p is [number, number] => p[0] !== null);
  const known = present.reduce((s, [, w]) => s + w, 0);
  const value = known ? present.reduce((s, [v, w]) => s + v * w, 0) / known : 0;
  const limit = price === 0 ? Math.min(cap, OTHER_GROUP_CAP) : cap;
  // A concave curve spreads the scores instead of piling them at the cap: 0.5 → 46%, 0.8 → 63%, 1 → 74%.
  const covered = value * (0.5 + 0.5 * known);
  // Another kind of product with almost no words in common, or anything with no word, type or brand in
  // common, is unrelated (a towel for an umbrella, a case fan for a rug).
  const sharesColor = Boolean(refColor && refColor === candColor);
  const unrelated =
    !forThisProduct &&
    brand.rel !== 'same' &&
    !sharesColor &&
    ((relation === 'other-type' && typeRel === 'different' && content.f1 < 0.4) ||
      (content.f1 < 0.1 && typeRel !== 'same' && typeRel !== 'related'));
  const score = unrelated ? 0 : Math.min(limit, Math.round(DIFFERENT_PRODUCT_CAP * covered ** 0.7));

  if (relation === 'similar' && typeRel === 'same' && ref.productType) reasons.push(good('type', `Aynı tür: ${ref.productType.label}`));
  if (brand.rel === 'same' && ref.brand) reasons.push(good('brand', `Aynı marka: ${ref.brand.display}`));
  if (price !== null) reasons.push(price >= 0.7 ? good('price', 'Fiyat aralığı yakın') : bad('price', price === 0 ? 'Fiyat çok farklı (2 kattan fazla)' : 'Fiyat aralığı farklı'));
  if (refColor && candColor && refColor === candColor) reasons.push(good('color', 'Aynı renk'));
  return { score, band: bandFor(score), relation, sameProduct: false, confidence: 'medium', reasons };
}
