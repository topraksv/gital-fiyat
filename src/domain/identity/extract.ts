import { brandAt, brandByName } from '../dictionaries/brand-index.ts';
import { BRAND_PHRASES, SERIES_PHRASES, type BrandEntry } from '../dictionaries/brands.ts';
import {
  ACCESSORY_NOUNS,
  TYPE_HEAD_WORDS,
  ALL_TYPE_TERMS,
  COMPATIBILITY_MARKERS,
  PHONE_CHIP_PATTERN,
  PRODUCT_TYPES,
  SERIES_TYPE,
  TYPE_BY_ID,
  WEAK_TYPE_TERMS,
  type CategoryId,
  type ProductType,
} from '../dictionaries/categories.ts';
import { ALL_COLOR_NAMES, COLOR_NAME_TO_FAMILY } from '../dictionaries/colors.ts';
import {
  isCommonEnglish,
  isDescriptor,
  isFluff,
  isPlainCommonWord,
  isProductDescriptor as isProductDescriptorWord,
  isTypeWord,
  stemTr,
} from '../dictionaries/descriptors.ts';
import { MATERIAL_PHRASES, PART_WORDS } from '../dictionaries/materials.ts';
import {
  CONDITION_PHRASES,
  CONDITION_RULES,
  DISCRIMINATORS,
  GENDER_TERMS,
  NOISE_PATTERNS,
  NOISE_PHRASES,
  NOISE_TOKENS,
  STOPWORDS,
  TOKEN_SYNONYMS,
  WARRANTY_PHRASES,
  WARRANTY_RULES,
} from '../dictionaries/phrases.ts';
import { findPhrase, fold, mayContain, normalizeText, phraseRegex, removePhrases, tokenize } from '../text/normalize.ts';
import { ATTRIBUTE_PATTERNS, extractAttributes } from './attributes.ts';
import { extractCodes } from './codes.ts';
import type { Attributes, BrandInfo, ColorInfo, Condition, Identity, ListingInput, Warranty } from './types.ts';

const BRAND_PHRASE_LIST: readonly string[] = [...BRAND_PHRASES.keys()];
const UNAMBIGUOUS_BRAND_PHRASES: readonly string[] = BRAND_PHRASE_LIST.filter((p) => !BRAND_PHRASES.get(p)?.ambiguous);
const SERIES_PHRASE_LIST: readonly string[] = [...SERIES_PHRASES.keys()];
const ACCESSORY_TERMS: readonly string[] = PRODUCT_TYPES.filter((p) => p.group === 'accessory').flatMap((p) => p.terms);
const longestFirst = (phrases: readonly string[]): string[] => [...phrases].sort((a, b) => b.length - a.length);
const MATERIAL_LIST: readonly string[] = longestFirst(Object.keys(MATERIAL_PHRASES));
const COLOR_NAMES_LONGEST_FIRST: readonly string[] = longestFirst(ALL_COLOR_NAMES);
const GIFT_CONNECTORS = new Set(['+', 've', '&', 'ile', 'veya']);
const GIFT_WORD = /^(?:hediye(?:li|si|siyle)?|dahil|dahildir)$/;
const PACK_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(\d{1,3})\s?'?(?:li|lu)(?:\s?(?:paket|set))?(?![a-z0-9])/g,
  /(?<![a-z0-9])(\d{1,3})\s?(?:adet|pcs|pack)(?![a-z0-9])/g,
  /(?<![a-z0-9])(\d{1,2})\s?(?:paket|paketi|koli)(?![a-z0-9])/g,
  // A count times a weight or volume: "2 x 3 KG", "400 ml x 6".
  /(?<![a-z0-9.,])(\d{1,2})\s?x\s?\d+(?:[.,]\d+)?\s?(?:kg|gr|g|ml|lt|l|cl)(?![a-z0-9])/g,
  /(?<![a-z0-9.,])\d+(?:[.,]\d+)?\s?(?:kg|gr|g|ml|lt|l|cl)\s?x\s?(\d{1,2})(?![a-z0-9.,])/g,
];
/** Accessory type for a noun that follows a product type ("telefon tutucu" → holder). */
const ACCESSORY_NOUN_TYPE: Readonly<Record<string, string>> = {
  kilif: 'case', kilifi: 'case', kapak: 'case', kapagi: 'case',
  tutucu: 'holder', tutucusu: 'holder', standi: 'holder',
  kordon: 'strap', kordonu: 'strap', kayis: 'strap', kayisi: 'strap',
  koruyucu: 'screen-protector', koruyucusu: 'screen-protector',
};
/** Brand fields that name no brand. */
const PLACEHOLDER_BRANDS = new Set(['diger', 'diğer', '-', 'genel', 'markasiz', 'no name', 'noname', 'other', 'oem', 'generic', 'yok', 'belirtilmemis']);
/** Comma, bracket, colon, " - ", " | ", "+": the model part of a title ends at the first of these. */
const CLAUSE_SEPARATOR = /\s[-|/]\s|[,()[\]:;|]|\s\+\s|\+/;
/** Shoe size after the product type: "41 1/3", "46.5", "44 EU". */
const SHOE_SIZE = /(?<![a-z0-9./])(3[3-9]|4\d|50)(?:\.(5))?(?:\s+([12])\/3)?(?:\s*eu)?(?![a-z0-9/]|\.\d)/g;
const LETTER_SIZE = /^(?:xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|sm|md|lg)$/;
/** Site names and "Fiyatı, Yorumları" written after the product name in page titles. */
const SITE_SUFFIX =
  /\s*[-|–—]\s*(?:fiyat[ıi](?!\p{L}).*|fiyatlar[ıi](?!\p{L}).*|yorumlar[ıi](?!\p{L}).*|trendyol(?!\p{L}).*|hepsiburada(?!\p{L}).*|n11(?!\p{L}).*|amazon(?:\.com\.tr)?(?!\p{L}).*|akak[çc]e(?!\p{L}).*|cimri(?!\p{L}).*|pttavm(?!\p{L}).*|teknosa(?!\p{L}).*|mediamarkt(?!\p{L}).*|vatan(?!\p{L}).*)$/iu;

/** "… Fiyatları ve Özellikleri", "… Fiyatı, Yorumları" written after a product name without a dash (N11). */
const SEO_SUFFIX = /\s+(?:en\s+ucuz\s+)?fiyat(?:[ıi]|lar[ıi])(?:\s*(?:ve|,)\s*(?:özellikleri|ozellikleri|yorumlar[ıi]))*\s*$/iu;

/** A reseller's name written before the product ("Misda Store Dercos …", "Ayka Shop …"). */
const SELLER_PREFIX = /^[\p{L}\d&.'-]{2,20}\s+(?:store|shop|market|mağaza|magaza|online|outlet|butik)\s+(?=\S)/iu;

/** Removes the site name and "Fiyatı, Yorumları" a shop writes after a product's name, and nothing of the name. */
export function stripSiteSuffix(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(SITE_SUFFIX, '').replace(SEO_SUFFIX, '').replace(/\s*[-|–—]\s*$/, '').trim();
}

/** Removes "Sponsorlu Reklam -" prefixes, site suffixes and the marketing tail after a colon (Amazon style titles). */
export function cleanTitle(raw: string): { title: string; sponsored: boolean; tail: string } {
  let title = stripSiteSuffix(raw).replace(SELLER_PREFIX, '').trim();
  let sponsored = false;
  const prefix = /^(?:sponsorlu(?:\s+reklam)?|sponsored|reklam)\s*[-–—:|]\s*/i;
  if (prefix.test(title)) {
    sponsored = true;
    title = title.replace(prefix, '');
  }
  let tail = '';
  const colon = title.indexOf(':');
  if (colon > 0) {
    const head = title.slice(0, colon).trim();
    if (head.split(' ').length >= 3) {
      tail = title.slice(colon + 1);
      title = head;
    }
  }
  return { title, sponsored, tail };
}

/**
 * Drops gifts and bundles from the text used for type and model words: "Plaj Şemsiyesi Taşıma Çantası
 * Hediyeli" → "Plaj Şemsiyesi". Removes up to four descriptive or type words around "hediye(li)" or
 * "dahil"; never a model number or a word like Pro/Max.
 */
export function stripGifts(norm: string): string {
  const tokens = norm.split(' ');
  const removable = (t: string) =>
    GIFT_CONNECTORS.has(t) || (!/\d/.test(t) && !DISCRIMINATORS.has(t) && !COLOR_NAME_TO_FAMILY.has(t) && (isTypeWord(t) || isDescriptor(t)));
  for (let i = 0; i < tokens.length; i++) {
    if (!GIFT_WORD.test(tokens[i] ?? '')) continue;
    let start = i;
    while (start > 0 && i - start < 4 && removable(tokens[start - 1] ?? '')) start--;
    let end = i + 1;
    if (start === i) while (end < tokens.length && end - i <= 2 && removable(tokens[end] ?? '')) end++;
    tokens.splice(start, end - start);
    i = start - 1;
  }
  return tokens.join(' ');
}

interface TypeMatch {
  readonly type: ProductType;
  readonly term: string;
  /** Position in the text; -1 when the type came from the source's category. */
  readonly index: number;
  readonly end: number;
}

const TERMS_LONGEST_FIRST: readonly { readonly type: ProductType; readonly term: string }[] = PRODUCT_TYPES.flatMap((type) =>
  type.terms.map((term) => ({ type, term })),
).sort((a, b) => b.term.length - a.term.length);

/** Every occurrence of the phrases (given longest first, so a longer one wins) in the text, without overlaps, in title order. */
function scanPhrases<I>(text: string, items: readonly I[], phraseOf: (item: I) => string, withSuffix: boolean): { item: I; index: number; end: number }[] {
  const taken: [number, number][] = [];
  const out: { item: I; index: number; end: number }[] = [];
  for (const item of items) {
    const phrase = phraseOf(item);
    if (!mayContain(text, phrase)) continue;
    for (const m of text.matchAll(phraseRegex(phrase, withSuffix))) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      taken.push([start, end]);
      out.push({ item, index: start, end });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Every product-type phrase in the text, without overlaps (longer phrases win), in title order. */
function typeMatches(text: string): TypeMatch[] {
  return scanPhrases(text, TERMS_LONGEST_FIRST, (t) => t.term, true).map(({ item, index, end }) => ({ type: item.type, term: item.term, index, end }));
}

/**
 * "iPhone 17 için kılıf", "Robot süpürge ile uyumlu fırça": the type before için/uyumlu is the target. "İçin"
 * must follow the type or its model number: "Kedi Maması Yetişkin İçin", "Ayakkabı Erkekler İçin" say who
 * uses the product.
 */
const isCompatTarget = (text: string, m: TypeMatch): boolean => {
  const next = text.slice(m.end).trim().split(' ').slice(0, 4);
  const marker = next.findIndex((w) => w === 'icin' || w === 'uyumlu');
  if (marker < 0) return false;
  return next[marker] === 'uyumlu' || next.slice(0, marker).every((w) => /\d/.test(w));
};

/** Where the first part of a title ends, for choosing its type: "Robot Süpürge ve Paspas" is a vacuum. */
const firstSeparator = (text: string): number => {
  const m = /\s[-|/]\s|[,()[\]:;|]|\s\+\s|\+|\sve\s|\s&\s/.exec(text);
  return m ? m.index : text.length;
};

interface TypeChoice {
  readonly match: TypeMatch | null;
  /** The product an accessory is made for ("iPhone 17 Pro için"), if the title says so. */
  readonly target: TypeMatch | null;
}

/**
 * The product type of a title. Turkish noun phrases end with their head ("Kauçuk Kayış Akıllı Saat" is
 * a watch, "Akıllı Saat Kayışı" a strap), so the last type phrase in the first part of the title wins;
 * a bundle written after "+" or a comma does not change it. Words that also appear as features (SSD in
 * a laptop, "saat" in "10 saat pil") count only when nothing else names the product.
 */
function chooseTitleType(text: string): TypeChoice {
  const all = typeMatches(text);
  const targets = all.filter((m) => isCompatTarget(text, m));
  const usable = all.filter((m) => !targets.includes(m));
  const strong = usable.filter((m) => !WEAK_TYPE_TERMS.has(m.term));
  const pool = strong.length ? strong : usable;
  const target = targets[0] ?? null;
  if (!pool.length) return { match: null, target };
  const end = firstSeparator(text);
  // A type word inside an adjective phrase is not the head: "Etek Dilimli" (skirt-cut) in a blind's title,
  // "Taşma Önleyici" (overflow-preventing, folded to the word for a collar) in a coffee machine's.
  const modifier = (m: TypeMatch) => /^\s*[a-z]{2,}(?:li|lu|ici|ucu)(?![a-z])/.test(text.slice(m.end));
  const main = pool.filter((m) => m.index < end);
  const heads = main.length > 1 ? main.filter((m) => !modifier(m)) : main;
  const chosen = heads.length ? heads : main;
  return { match: chosen.length ? (chosen[chosen.length - 1] ?? null) : (pool[0] ?? null), target };
}

/**
 * The title's own type first (a seller's breadcrumb can be off: a bin with a toilet brush filed under
 * "Banyo Setleri"), then the source's breadcrumb (most specific part first), then a product line.
 */
function detectType(text: string, structured: string | null | undefined, title: TypeChoice, gtin: string | null | undefined): TypeMatch | null {
  if (title.match && !WEAK_TYPE_TERMS.has(title.match.term)) return title.match;
  if (structured) {
    const parts = structured
      .split(/\s*(?:>|\/|\||»|›|,)\s*/)
      .map((p) => normalizeText(p))
      .filter(Boolean)
      .reverse();
    for (const part of parts) {
      const m = chooseTitleType(part).match;
      if (m) return { ...m, index: -1, end: -1 };
    }
  }
  const series = findPhrase(text, Object.keys(SERIES_TYPE));
  const seriesType = series ? TYPE_BY_ID.get(SERIES_TYPE[series.phrase] ?? '') : undefined;
  // A weak word ("SSD" in a MacBook title) loses to a product line that names the type.
  if (title.match && !(seriesType && WEAK_TYPE_TERMS.has(title.match.term))) return title.match;
  if (seriesType) return { type: seriesType, term: series?.phrase ?? '', index: series?.index ?? -1, end: -1 };
  // A barcode in the book range (978, 979) is a book, whatever its title says ("Nutuk (Mustafa Kemal Atatürk)").
  const book = gtin && /^97[89]\d{10}$/.test(gtin) ? TYPE_BY_ID.get('book') : undefined;
  return book ? { type: book, term: '', index: -1, end: -1 } : null;
}

/**
 * Accessory: the title's type is an accessory, an accessory noun follows the product type ("Robot
 * Süpürge Yedek Fırça"), or the title says which product it is made for ("için", "uyumlu").
 */
function accessoryType(text: string, title: TypeChoice): ProductType | null {
  const m = title.match;
  if (m?.type.group === 'accessory') return m.type;
  let part: string | null = null;
  if (m) {
    // "Şemsiyesi Kazığı", "Şemsiye Demir Kazık": an accessory noun within the next two words, unless a
    // new type phrase starts first. A part noun there in its possessive form is the product's part ("Robot Süpürge
    // Bataryası", "Kahve Makinesi Sensör Grubu"); bare, it may be a feature ("Tıraş Makinesi Batarya Enerjili"). It
    // is named last, so a "made for" title still gets its own accessory type ("… Uyumlu Kulaklık Ucu" is ear tips).
    const after = text.slice(m.end);
    for (const next of tokenize(after.slice(0, firstSeparator(after))).slice(0, 2)) {
      const accessory = ACCESSORY_NOUN_TYPE[next] ?? (ACCESSORY_NOUNS.includes(next) ? 'spare-part' : null);
      if (accessory) return TYPE_BY_ID.get(accessory) ?? null;
      if (PART_HEADS.has(next) && /[iu]$/.test(next)) part ??= next;
      if (isTypeWord(next)) break;
    }
  }
  const forProduct = madeForProduct(text);
  if (title.target || forProduct || findPhrase(text, COMPATIBILITY_MARKERS)) {
    const term = findPhrase(text, ACCESSORY_TERMS, true);
    if (term) return PRODUCT_TYPES.find((p) => p.group === 'accessory' && p.terms.includes(term.phrase)) ?? null;
    if ((title.target && !m) || forProduct) return TYPE_BY_ID.get('spare-part') ?? null;
    // "… S10t (BHR5887EU) Uyumlu Yan Fırça": made for a product, and a part is the last thing it names.
    const end = headWords(withoutTrailingTarget(text)).pop();
    if (end && PART_HEADS.has(end)) return TYPE_BY_ID.get(ACCESSORY_NOUN_TYPE[end] ?? 'spare-part') ?? null;
  }
  // Turkish noun phrases end with their head: "… Dikey Süpürge Batarya", "… Watch 7 Kasa Koruyucu",
  // "… Cam Silme Aparatı Karcher ile Uyumlu".
  const clause = text.slice(0, firstSeparator(text));
  const last = headWords(withoutTrailingTarget(clause)).pop();
  // "Bebek Bezi", "Mop Bezi" are product types of their own: the head is the end of a type phrase.
  // "Külot Bez" after "Bebek Bezi" is the same head without its suffix.
  const stem = (t: string) => t.replace(/(?:leri|lari|si|su|i|u)$/, '');
  const typeHead = (t: string) =>
    typeMatches(clause).some((x) => x.type.group !== 'accessory' && stem(clause.slice(x.index, x.end).split(' ').pop() ?? '') === stem(t));
  if (last && PART_HEADS.has(last) && !typeHead(last)) return TYPE_BY_ID.get(ACCESSORY_NOUN_TYPE[last] ?? 'spare-part') ?? null;
  return part ? (TYPE_BY_ID.get(ACCESSORY_NOUN_TYPE[part] ?? 'spare-part') ?? null) : null;
}

const SERIES_NUMBER = /(?<![a-z0-9])(\d{1,5}[a-z]?)\s+(?:seri|serisi|series)(?![a-z])|(?<![a-z])(?:serie|series|seri|serisi)\s+(\d{1,5}[a-z]?)(?![a-z0-9])/g;
/** "… Cam Silme Aparatı Karcher ile Uyumlu": the product it is made for, written last, is not the head. */
function withoutTrailingTarget(clause: string): string {
  const tokens = tokenize(clause);
  if (!['uyumlu', 'uyumludur'].includes(tokens[tokens.length - 1] ?? '')) return clause;
  tokens.pop();
  if (tokens[tokens.length - 1] === 'ile') tokens.pop();
  for (let n = 0; n < 6 && tokens.length > 1; n++) {
    const t = tokens[tokens.length - 1] ?? '';
    const brandHere = brandAt(tokens, tokens.length - 1);
    if (!/\d/.test(t) && !(brandHere && brandHere.length === 1)) break;
    tokens.pop();
  }
  return tokens.join(' ');
}

/** Head nouns that name a part or a consumable of another product. */
const PART_HEADS = new Set([
  'koruyucu', 'koruyucusu', 'kilif', 'kilifi', 'kordon', 'kordonu', 'kayisi', 'batarya', 'bataryasi', 'pedi', 'pedleri',
  'sungeri', 'bez', 'bezi', 'bezleri', 'torbasi', 'torbalari', 'bicak', 'bicagi', 'bicaklari', 'filtresi', 'filtreleri',
  'basligi', 'basliklari', 'basliklar', 'kartusu', 'hortumu', 'aparati', 'aparatlari', 'adaptoru', 'kablosu', 'yedek', 'aksesuari',
  'aksesuarlari', 'tutucusu', 'standi', 'kapagi', 'contasi', 'ucu', 'uclari', 'yedegi', 'parcasi', 'kiti', 'memesi',
  'teker', 'tekeri', 'tekerlek', 'tekerlegi', 'tekerlekleri', 'motoru', 'sensoru', 'filtre', 'firca', 'fircasi',
  'fircalari', 'haznesi', 'minderi', 'minderleri', 'iskeleti', 'rezistans', 'rezistansi', 'karti', 'sensor', 'grubu',
]);
/** "Seti", "Takımı", "Paketi" name how a thing is sold, not what it is: "Mop Bez Seti" is cloths. */
const PACKAGING_WORDS = new Set(['seti', 'set', 'takimi', 'takim', 'paketi', 'paket', 'adet', 'li', 'lu', 'kutu', 'kutusu']);

/** The words of a phrase that can be its head, in order: no numbers, colors, marketing or packaging words. */
const headWords = (phrase: string): string[] =>
  tokenize(phrase).filter((t) => !/\d/.test(t) && !COLOR_NAME_TO_FAMILY.has(t) && !isFluff(t) && !PACKAGING_WORDS.has(t));

/** A model code, but not a measure ("4000mah", "44mm"). */
const UNIT_TOKEN = /^\d+(?:[.,]\d+)?(?:mm|cm|m|ml|lt|l|gb|tb|mb|mah|wh|w|kw|pa|kpa|kg|gr|g|v|hz|mhz|ghz|inc|inch|cc|oz|mp|dpi|rpm|bar|li|lu)$/;
/**
 * "Jbl ile Uyumlu Kulaklık Pedi", "Karcher Sc2 Sc3 Uyumlu Mop Bezi", "QP220/51 Yedek Bıçak": the listing is
 * made for another product. The words before "uyumlu" / "için" (back to the previous comma or dash) must
 * name a product: a known brand, a model code or a part ("Zemin Başlığı ile uyumlu"). So "İndüksiyon
 * Uyumlu Tava", "Android ve iOS Uyumlu Saat" and "… 42143 - Yetişkinler için" stay products of their own.
 */
function madeForProduct(text: string): boolean {
  // "Yedek Bıçak" is a spare; "… Super Kit + Cam Başlığı ve Yedek Temizlik Seti" is the machine with spares.
  const first = tokenize(text.slice(0, firstSeparator(text)));
  if (first.includes('yedek') || first.includes('compatible') || first.includes('replacement')) return true;
  for (const marker of text.matchAll(/(?<![a-z])(?:uyumlu|uyumludur|icin)(?![a-z])/g)) {
    const lead = text.slice(0, marker.index);
    const cut = Math.max(...[...lead.matchAll(/\s[-|/]\s|[,()[\]:;|]|\s\+\s/g)].map((m) => (m.index ?? 0) + m[0].length), 0);
    // "JBL için" names a product; "Kuru Saçlar için" a use: for "için" only the two words before count.
    const before = tokenize(lead.slice(cut))
      .filter((t) => t !== 'ile' && t !== 've')
      .slice(marker[0] === 'icin' ? -2 : -6);
    const named = before.some((t, k) => {
      if (/[a-z]/.test(t) && /\d/.test(t) && !UNIT_TOKEN.test(t)) return true;
      if (PART_HEADS.has(t)) return true;
      const brandHere = brandAt(before, k);
      return Boolean(brandHere && !brandHere.entry.ambiguous);
    });
    if (!named) continue;
    // "X uyumlu Y": Y is what is sold. A part ("Pedi", "Toz Torbası") or a word no type knows makes it an
    // accessory; a product type of its own ("PS5 Uyumlu Gaming Kulaklık") keeps it a product.
    const rest = text.slice((marker.index ?? 0) + marker[0].length);
    const phrase = rest.slice(0, firstSeparator(rest));
    const head = headWords(phrase).pop();
    // "Bosch Uyumlu BBS711ANM, BBS711TR, …": only model codes follow, the listing is made for them.
    if (!head) {
      if (/[a-z]+\d/.test(phrase)) return true;
      continue;
    }
    if (PART_HEADS.has(head)) return true;
    const product = typeMatches(phrase).some((m) => m.type.group !== 'accessory' && phrase.slice(m.index, m.end).split(' ').pop() === head);
    if (!product) return true;
  }
  return false;
}

/** Shoe size or clothing letter size written after the product type ("… Ayakkabı Antrasit 46.5", "… Tişört - M"). */
function detectSize(text: string, category: CategoryId | null, typeEnd: number): { value: string; raw: string } | null {
  if (category === 'baby') {
    // Diaper sizes: "4 Numara", "Beden 4", "No: 4", "4 Beden".
    const m = /(?<![a-z0-9.])([1-8])\+?\s*(?:numara|beden)(?![a-z])|(?<![a-z])(?:beden|no)\s*:?\s*([1-8])\+?(?![0-9])/.exec(text);
    const value = m?.[1] ?? m?.[2];
    return m && value ? { value, raw: m[0] } : null;
  }
  if (category !== 'shoes' && category !== 'clothing') return null;
  const after = typeEnd >= 0 ? text.slice(typeEnd) : text;
  if (category === 'shoes') {
    const hits = [...after.matchAll(SHOE_SIZE)];
    const last = hits[hits.length - 1];
    if (!last) return null;
    const value = `${last[1]}${last[2] ? '.5' : ''}${last[3] ? ` ${last[3]}/3` : ''}`;
    return { value, raw: last[0] };
  }
  const tokens = tokenize(after);
  const tail = tokens.slice(-2);
  const letter = tail.reverse().find((t) => LETTER_SIZE.test(t));
  const value = letter === 'sm' ? 'S' : letter === 'md' ? 'M' : letter === 'lg' ? 'L' : letter?.toUpperCase();
  return letter && value ? { value, raw: letter } : null;
}

/** Materials of the product body; a material that describes a part ("cam kapaklı") is left out. */
function detectMaterials(text: string): string[] {
  const families = new Set<string>();
  for (const hit of findAllPhrases(text, MATERIAL_LIST)) {
    const next = tokenize(text.slice(hit.index + hit.phrase.length))[0] ?? '';
    if (PART_WORDS.some((p) => next.startsWith(p))) continue;
    const family = MATERIAL_PHRASES[hit.phrase];
    if (family) families.add(family);
  }
  return [...families].sort();
}

const isNoise = (t: string): boolean => STOPWORDS.has(t) || NOISE_TOKENS.has(t) || NOISE_PATTERNS.some((re) => re.test(t));
const isMaterialWord = (t: string): boolean => MATERIAL_PHRASES[t] !== undefined;

/** Words that name the model rather than describe it. */
function isIdentifier(t: string): boolean {
  if (/\d/.test(t) || DISCRIMINATORS.has(t)) return true;
  if (t.length === 1) return true;
  return !isDescriptor(t) && !isTypeWord(t) && !isMaterialWord(t) && !COLOR_NAME_TO_FAMILY.has(t);
}

/**
 * Tokens of the masked text. Single letters are kept after a number or before a model word ("Cloud 3 S",
 * "X Ultra 360"); otherwise they are noise.
 */
function wordsIn(masked: string): string[] {
  const raw = tokenize(masked)
    .map((t) => TOKEN_SYNONYMS[t] ?? t)
    .filter((t) => !isNoise(t));
  return raw.filter((t, i) => {
    if (t.length >= 2 || /\d/.test(t)) return true;
    if (t === 'a' || t === 'e') return false;
    const prev = raw[i - 1] ?? '';
    const next = raw[i + 1] ?? '';
    return /^\d{1,2}$/.test(prev) || DISCRIMINATORS.has(next);
  });
}

const unique = (tokens: readonly string[]): string[] => [...new Set(tokens)];

/**
 * The head noun of a title: what the product is when the type dictionary does not know it. Turkish noun
 * phrases end with their head ("Buharlı Temizleyici", "Çöp Kovası", "Mutfak Şefi"), so it is the last
 * word of the model clause that is not a code, a model name, an adjective (-li, -siz), a color, a
 * material, a size or a marketing word. Returned as a stem ("temizleyici", "kova").
 */
function headNoun(clause: string, brand: BrandInfo | null): string | null {
  const brandWords = new Set(brand ? brand.name.split(/\s+/) : []);
  const words = wordsIn(clause);
  for (let i = words.length - 1; i >= 0; i--) {
    const t = words[i] ?? '';
    if (t.length < 3 || /\d/.test(t) || brandWords.has(t) || DISCRIMINATORS.has(t) || isFluff(t)) continue;
    if (COLOR_NAME_TO_FAMILY.has(t) || isMaterialWord(t) || CUT_WORDS.has(t)) continue;
    if (/(?:li|lu|siz|suz|lik|luk)$/.test(t) && t.length >= 5) continue;
    // A model name (a word no dictionary knows) is not the head, unless the title has nothing else.
    if (!isTypeWord(t) && !isDescriptor(t)) continue;
    // A type word that only modifies ("Oto", "Akıllı" of "Oto Koltuğu", "Akıllı Saat") is not a head.
    if (isTypeWord(t) && !TYPE_HEAD_WORDS.has(t) && !TYPE_HEAD_WORDS.has(stemTr(t)) && !isDescriptor(t)) continue;
    if (isTypeWord(t) || !isProductDescriptorWord(t)) return stemTr(t);
  }
  return null;
}

/** Size and cut words in a model name: "Bella Kısa Midi" is another item than "Bella Midi". */
const CUT_WORDS = new Set(['kisa', 'uzun', 'buyuk', 'kucuk', 'orta', 'genis', 'dar', 'maxi', 'midi', 'jumbo', 'compact', 'kompakt']);

/**
 * The model part of a title: the first clause that names a model, cut before the product type when
 * the model comes first ("Lenovo Yoga 7 … Dizüstü Bilgisayar"). Words after it are feature lists,
 * colors and seller codes.
 */
/** The clause that holds the model name, and the model part inside it. */
function modelClause(masked: string): { clause: string; part: string } {
  const clauses = masked.split(CLAUSE_SEPARATOR);
  const named = (c: string) => wordsIn(c).some((t) => isIdentifier(t) && !DISCRIMINATORS.has(t));
  let clause = clauses.find(named) ?? clauses[0] ?? '';
  // A one-word note after a full first clause ("… Nevresim Takımı (PP)") is not the model name.
  if (clause !== clauses[0] && wordsIn(clauses[0] ?? '').length >= 3 && wordsIn(clause).length <= 1) clause = clauses[0] ?? '';
  const first = typeMatches(clause)[0];
  if (first) {
    const before = clause.slice(0, first.index);
    if (wordsIn(before).some((t) => isIdentifier(t) && !DISCRIMINATORS.has(t))) return { clause, part: before };
  }
  return { clause, part: clause };
}

/**
 * Sold with something else: a gift ("Kılıf Hediyeli"), or a thing joined with "+" after the product ("Temizleyici
 * + Cam Başlığı", "Şampuan + Saç Kremi"). A "+" before a number or a colour is not one ("Pro+ 5G", "Pro+ Mavi").
 */
function isBundle(norm: string): boolean {
  if (norm.split(' ').some((t) => /^hediye(?:li|si|siyle)?$/.test(t))) return true;
  for (const plus of norm.matchAll(/\+/g)) {
    const rest = norm.slice((plus.index ?? 0) + 1).trim();
    const phrase = rest.slice(0, firstSeparator(rest));
    const words = tokenize(phrase);
    if (words.some((t) => PART_HEADS.has(t) || ACCESSORY_NOUNS.includes(t)) || typeMatches(phrase).length) return true;
  }
  return false;
}

export function extractIdentity(input: ListingInput): Identity {
  const { title, sponsored, tail } = cleanTitle(input.title);
  const norm = normalizeText(title);
  const tailNorm = normalizeText(tail);
  const text = stripGifts(norm);

  const colorHits = findAllPhrases(text, COLOR_NAMES_LONGEST_FIRST);
  // Color words are removed before type detection: "Krem Rengi Kazak" is a sweater, not a cream.
  const typeText = removePhrases(` ${text} `, colorHits.map((h) => h.phrase)).trim();
  const titleType = chooseTitleType(typeText);
  const match = detectType(typeText, input.category, titleType, input.gtin);
  const accessory = accessoryType(typeText, titleType);
  const isAccessory = accessory !== null;
  const productType = accessory ?? match?.type ?? null;
  const category: CategoryId | null = productType?.group ?? null;

  const codes = extractCodes(title, input);
  const brand = detectBrand(norm, input.brand, isAccessory) ?? probableBrand(norm, title);
  // A colour word inside the brand's name is no colour ("Tonny Black", "Black & Decker").
  const brandSpans = brand ? [...text.matchAll(phraseRegex(brand.name))].map((m) => [m.index, m.index + m[0].length] as const) : [];
  const colours = colorHits.filter((h) => !brandSpans.some(([s, e]) => h.index >= s && h.index < e));
  let attributes: Attributes = extractAttributes(norm, category);
  // Free text like "iphone 17 pro 256": a bare storage size after a phone/tablet model.
  const bare =
    (category === 'phone' || category === 'tablet') && attributes.storageGb === undefined
      ? /(?<![a-z0-9.])(32|64|128|256|512)(?![a-z0-9.])/.exec(norm)
      : null;
  if (bare) attributes = { ...attributes, storageGb: Number(bare[1]) };
  const size = attributes.size === undefined ? detectSize(typeText, category, titleType.match?.end ?? -1) : null;
  if (size) attributes = { ...attributes, size: size.value };
  const materials = detectMaterials(text);
  if (materials.length) attributes = { ...attributes, materials };
  // A Türkiye part number (Apple "…TU/A", Samsung "…TUR") is the official distribution.
  const detected = detectWarranty(`${norm} ${tailNorm}`);
  const warranty = detected === 'unknown' && (codes.apple?.region === 'TU' || codes.samsung?.region === 'TUR') ? 'official' : detected;
  // The store page's structured data knows a refurbished or used item even when its title does not.
  const condition = input.condition && input.condition !== 'new' ? input.condition : detectCondition(`${norm} ${tailNorm}`);
  const packCount = detectPack(norm);

  // "Note 14 Pro+", "S10 FE+": a plus written onto a model word is part of the name, not a separator.
  // A plus after a measure ("9 Lt+ Deterjan") joins two things.
  let masked = ` ${text.replace(/(?<![a-z0-9])([a-z0-9.,]+)\+(?![a-z0-9+])/g, (_m, word: string) =>
    UNIT_TOKEN.test(word) || /^(?:lt|l|litre|ml|kg|gr|g|cm|mm|gb|tb|adet)$/.test(word) ? `${word} ` : `${word} plus`,
  )} `;
  for (const code of [codes.apple?.raw, codes.samsung?.raw, codes.style?.raw]) {
    if (code) masked = masked.split(code.toLowerCase()).join(' ');
  }
  masked = masked.replace(/(?<!\d)\d{3}\.\d{3}\.\d{2}(?!\d)/g, ' ');
  if (category === 'phone') masked = masked.replace(PHONE_CHIP_PATTERN, ' ');
  masked = removePhrases(masked, NOISE_PHRASES);
  masked = removePhrases(masked, WARRANTY_PHRASES);
  masked = removePhrases(masked, CONDITION_PHRASES);
  masked = removeBrand(masked, brand);
  masked = removePhrases(masked, colorHits.map((h) => h.phrase));
  if (size) {
    // The size is the last word that reads so; the same letters inside a word ("S" of "Standart") are not it.
    const raw = size.raw.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const at = [...masked.matchAll(new RegExp(`(?<![a-z0-9])${raw}(?![a-z0-9])`, 'g'))].pop();
    if (at) masked = `${masked.slice(0, at.index)} ${masked.slice(at.index + at[0].length)}`;
  }
  // Packs first: "2 x 3kg" goes whole, not as a weight that leaves "2 x".
  for (const re of PACK_PATTERNS) masked = masked.replace(re, ' ');
  for (const re of ATTRIBUTE_PATTERNS) masked = masked.replace(re, ' ');
  if (bare) {
    // The first of the size the text wrote, by the same fixed pattern: no pattern is built from the text.
    let left = true;
    masked = masked.replace(/(?<![a-z0-9.])(?:32|64|128|256|512)(?![a-z0-9.])/g, (m) => (left && m === bare[1] ? ((left = false), ' ') : m));
  }
  // The model part is found before gender words go: "Bebek Arabası" must stay a type phrase.
  const genders = GENDER_TERMS.map((g) => g.phrase);
  const located = modelClause(masked);
  const part = removePhrases(located.part, genders);
  const clauseText = removePhrases(located.clause, genders);
  // "Logitech 910-006929, MX Anywhere 3S, Siyah": a clause that holds only a code does not name the model.
  const names = (c: string) => wordsIn(c).some((t) => isIdentifier(t) && !DISCRIMINATORS.has(t) && !isLongCode(t));
  const codeOnly = !names(clauseText) && wordsIn(clauseText).some(isLongCode);
  const nameClause = codeOnly ? removePhrases(masked.split(CLAUSE_SEPARATOR).find(names) ?? clauseText, genders) : clauseText;
  masked = removePhrases(masked, genders);

  // The marketing text after a colon (Amazon) may name the model ("…MacBook Air: … Apple M5 çip"); its
  // words join the content as feature-list words.
  const colonTail = tailNorm ? wordsIn(removePhrases(` ${tailNorm} `, [...NOISE_PHRASES, ...WARRANTY_PHRASES])) : [];
  const contentTokens = unique([...wordsIn(masked), ...colonTail]);
  // The head of the first clause; when that clause is only a name ("Philips Airstyler 3000, 3 Stil Eki,
  // 800G Sıcak Hava Fırçası"), the head of the rest of the title (a bundle after "+" aside).
  const head = headNoun(clauseText, brand) ?? headNoun(text.split(/\s\+\s|\+/)[0] ?? '', brand);
  const withoutTypes = removePhrases(removePhrases(masked, ALL_TYPE_TERMS, true), ACCESSORY_NOUNS);
  const modelTokens = unique(wordsIn(withoutTypes));
  const partWords = wordsIn(removePhrases(removePhrases(part, ALL_TYPE_TERMS, true), ACCESSORY_NOUNS));
  // A model name is short: its first five words (a long run before the type word is a description).
  const primary = new Set(partWords.filter((t) => t !== (brand?.source === 'probable' ? brand.name : null)).slice(0, 5));
  // Brand initials written as a word ("UA" for Under Armour, "CK" for Calvin Klein) name the brand.
  const initials = brand ? brand.name.split(/\s+/).filter((w) => w !== '&' && w !== 've').map((w) => w[0]).join('') : '';
  const probable = brand?.source === 'probable' ? brand.name : null;
  // Brand + model + type: the one or two words right after a brand at the start of the title are the
  // model name even when they are everyday words ("Freecamp Wayne", "Calvin Klein One", "Dercos Energy").
  const slot = new Set<string>();
  if (brand && brand.source !== 'unverified' && leadsWith(norm, brand.name)) {
    // The first word may be Turkish ("Karaca Hatır"); a second one must be a foreign word ("Ingenio
    // Exception", "Dercos Energy"): a Turkish word after the model name describes it ("Lia Seyahat").
    partWords
      .filter((w) => w !== probable)
      .slice(0, 2)
      .every((t, i) => {
        if (isIdentifier(t)) return true;
        if (!isPlainCommonWord(t) || isTypeWord(t) || isMaterialWord(t) || COLOR_NAME_TO_FAMILY.has(t)) return false;
        if (i > 0 && !isCommonEnglish(t)) return false;
        slot.add(t);
        return true;
      });
  }
  // A probable brand (unknown first word) is compared through the brand, not as a model word. Long
  // codes are often left out by sellers: they prove a match when shared but are not required.
  // In a short model name, a word between two model words is part of it, even an everyday one:
  // "MX Master 3S" / "MX Anywhere 3S". (In a long one a missing word already shows.)
  // Words before a known brand are a seller's name ("Kursan Logitech Mx Anywhere 3s").
  const brandAtIndex = brand?.verified ? phraseRegex(brand.name).exec(norm)?.index ?? -1 : -1;
  const sellerWords = new Set(brandAtIndex > 0 ? tokenize(norm.slice(0, brandAtIndex)) : []);
  const ordered = partWords.filter((t) => primary.has(t) && !sellerWords.has(t));
  const shortName = ordered.filter((t) => isIdentifier(t) || slot.has(t)).length <= 2;
  ordered.forEach((t, i) => {
    const prev = ordered[i - 1];
    const next = ordered[i + 1];
    if (!shortName || !prev || !next || !isIdentifier(prev) || !isIdentifier(next) || isIdentifier(t)) return;
    if (!/\d/.test(prev) && !/\d/.test(next)) return;
    // Model names are foreign words; a Turkish word there describes ("M5 çipli 13 inç").
    if (!isCommonEnglish(t) || /(?:li|lu)$/.test(t)) return;
    if (t.length < 3 || isTypeWord(t) || isMaterialWord(t) || COLOR_NAME_TO_FAMILY.has(t) || DISCRIMINATORS.has(t) || isFluff(t)) return;
    slot.add(t);
  });
  // "3000 Serisi", "Serie 4", "Series 5000" name a product line, not a model: the number still tells two
  // lines apart, but it does not prove the model.
  const seriesWords = new Set(['serie']);
  for (const m of norm.matchAll(SERIES_NUMBER)) seriesWords.add(m[1] ?? m[2] ?? '');
  const isKey = (t: string) => (isIdentifier(t) || slot.has(t)) && t !== probable && t !== initials && !seriesWords.has(t);
  const keyTokens = modelTokens.filter((t) => isKey(t) && primary.has(t) && !isLongCode(t));
  const hasModelName = keyTokens.some((t) => !DISCRIMINATORS.has(t));
  // Words after the model part: long feature lists weigh less in the full-title comparison.
  const partContent = new Set(wordsIn(clauseText));
  const tailTokens = contentTokens.filter((t) => !partContent.has(t));
  // A brand written twice ("Pro Plan Pro Plan …") or by a seller is not a model word.
  const brandTokens = new Set(brand ? brand.name.split(/\s+/) : []);
  // A type read from the breadcrumb ("Köpek Maması") searches with the title's own word for it ("Poodle Maması").
  const ownTypeWords = productType ? typeWordsOf(title, productType) : [];
  const typeWords = ownTypeWords.length || !titleType.match ? ownTypeWords : typeWordsOf(title, titleType.match.type);

  return {
    title,
    normTitle: norm,
    brand,
    productType,
    typeWeak: !accessory && Boolean(match && WEAK_TYPE_TERMS.has(match.term)),
    head,
    category,
    isAccessory,
    bundle: isBundle(norm),
    codes,
    contentTokens,
    tailTokens,
    modelTokens,
    keyTokens,
    softKeys: keyTokens.filter((t) => slot.has(t)),
    nameTokens: unique(wordsIn(removePhrases(removePhrases(nameClause, ALL_TYPE_TERMS, true), ACCESSORY_NOUNS))).filter(
      (t) => !brandTokens.has(t) && !sellerWords.has(t) && t !== initials && !isLongCode(t) && t !== 'serie',
    ),
    cutWords: [...primary].filter((t) => CUT_WORDS.has(t)),
    extraKeys: modelTokens.filter((t) => isKey(t) && !keyTokens.includes(t)),
    descTokens: modelTokens.filter((t) => !isKey(t)),
    discriminators: hasModelName ? keyTokens.filter((t) => DISCRIMINATORS.has(t)) : [],
    digitTokens: modelTokens.filter((t) => isKey(t) && primary.has(t) && /\d/.test(t)),
    longCodes: contentTokens.filter(isLongCode),
    attributes,
    color: toColor(input.color, colours[0]?.phrase ?? findAllPhrases(tailNorm, COLOR_NAMES_LONGEST_FIRST)[0]?.phrase, compoundColor(text, colours)),
    warranty,
    condition,
    packCount,
    sponsored: sponsored || Boolean(input.sponsored),
    price: input.price ?? null,
    imageHash: input.imageHash ?? null,
    imageColor: input.imageColor ?? null,
    groupConfirmed: input.groupConfirmed ?? null,
    // Search queries also carry a model code of the model part ("HD9650/90").
    queryWords: wordsOf(title, new Set([...keyTokens, ...modelTokens.filter((t) => primary.has(t) && isLongCode(t))])),
    typeWords,
  };
}

/**
 * A manufacturer or model code: letters and digits mixed, at least six characters ("ls27hg800suxuf",
 * "83jr00aetr", "hd9650/90", "981-001569"). Shared by two titles, it names the same product.
 */
function isLongCode(t: string): boolean {
  const compact = t.replace(/[-/.]/g, '');
  if (compact.length < 6 || !/\d/.test(compact)) return false;
  if (/^\d+$/.test(compact)) return compact.length >= 7;
  return /[a-z]/.test(compact) && (compact.match(/\d/g)?.length ?? 0) >= 2;
}

function detectBrand(norm: string, structuredRaw: string | null | undefined, isAccessory: boolean): BrandInfo | null {
  const structured = structuredRaw && !PLACEHOLDER_BRANDS.has(fold(structuredRaw).trim()) ? structuredRaw : null;
  const structuredNorm = structured ? normalizeText(structured) : '';
  const structuredEntry = structuredNorm ? (BRAND_PHRASES.get(structuredNorm) ?? brandByName(structuredNorm)) : undefined;
  if (structuredEntry) return info(structuredEntry, 'structured');

  const lead = leadingBrand(norm);
  if (lead) return info(lead, 'title');

  // A brand the dictionary does not know ("Form Outdoor"), confirmed by the title starting with it.
  if (structuredNorm && leadsWith(norm, structuredNorm)) {
    return { name: structuredNorm, display: (structured ?? '').trim(), verified: true, source: 'title-confirmed' };
  }

  if (!isAccessory) {
    const series = findPhrase(norm, SERIES_PHRASE_LIST);
    const seriesEntry = series ? SERIES_PHRASES.get(series.phrase) : undefined;
    if (seriesEntry) return info(seriesEntry, 'series');
    const anywhere = findPhrase(norm, UNAMBIGUOUS_BRAND_PHRASES);
    const anywhereEntry = anywhere ? BRAND_PHRASES.get(anywhere.phrase) : undefined;
    if (anywhereEntry) return info(anywhereEntry, 'title');
  }

  if (structuredNorm) {
    return { name: structuredNorm, display: (structured ?? '').trim(), verified: false, source: 'unverified' };
  }
  return null;
}

/**
 * Marketplace titles start with the brand. An unknown first word that is not a common or descriptive
 * word, a type, a color or a number is probably the brand ("Geseus", "Pyramith").
 */
function probableBrand(norm: string, title: string): BrandInfo | null {
  const first = tokenize(norm)[0];
  if (!first || first.length < 3 || /\d/.test(first) || isNoise(first)) return null;
  if (isDescriptor(first) || isTypeWord(first) || isMaterialWord(first) || COLOR_NAME_TO_FAMILY.has(first)) return null;
  if (DISCRIMINATORS.has(first) || GENDER_TERMS.some((g) => g.phrase === first) || SERIES_TYPE[first]) return null;
  const display = title.split(/\s+/)[0]?.replace(/[^\p{L}\p{N}&'-]/gu, '') ?? first;
  return { name: first, display, verified: false, source: 'probable' };
}

const info = (entry: BrandEntry, source: BrandInfo['source']): BrandInfo => ({
  name: entry.name,
  display: entry.display,
  verified: true,
  source,
});

/** True when one of the first three words of the text start the phrase. */
export function leadsWith(norm: string, phrase: string): boolean {
  const m = phraseRegex(phrase).exec(norm);
  if (!m) return false;
  return norm.slice(0, m.index).trim().split(' ').filter(Boolean).length <= 2;
}

/**
 * A brand among the first words of the title (curated or listed by Akakçe). Ambiguous brands ("Mavi",
 * "Enjoy") only count as the first word.
 */
function leadingBrand(norm: string): BrandEntry | null {
  const tokens = tokenize(norm);
  const first = brandAt(tokens, 0);
  if (first) return first.entry;
  const second = brandAt(tokens, 1);
  return second && !second.entry.ambiguous ? second.entry : null;
}

/** Removes the brand from model words. An unverified brand stays: it may be the series ("MORUM"). */
function removeBrand(masked: string, brand: BrandInfo | null): string {
  if (!brand?.verified) return masked;
  const entry = BRAND_PHRASES.get(brand.name) ?? brandByName(brand.name);
  const phrases = entry ? [entry.name, ...(entry.aliases ?? [])] : [brand.name];
  if (entry?.ambiguous || brand.source === 'title-confirmed') {
    const m = phraseRegex(brand.name).exec(masked);
    return m && masked.slice(0, m.index).trim().split(' ').filter(Boolean).length <= 2
      ? masked.slice(0, m.index) + masked.slice(m.index + m[0].length)
      : masked;
  }
  return removePhrases(masked, phrases);
}

function detectWarranty(text: string): Warranty {
  for (const rule of WARRANTY_RULES) if (rule.pattern.test(text)) return rule.value;
  return 'unknown';
}

function detectCondition(text: string): Condition {
  for (const rule of CONDITION_RULES) if (rule.pattern.test(text)) return rule.value;
  return 'new';
}

/** Counts written in different ways multiply ("88 Adet … (2 Paketi)" is 176); one written twice does not. */
function detectPack(norm: string): number {
  const counts = new Set<number>();
  for (const re of PACK_PATTERNS) {
    re.lastIndex = 0;
    const m = re.exec(norm);
    if (m) counts.add(Number(m[1]));
  }
  const n = [...counts].reduce((a, b) => a * b, 1);
  return n >= 2 && n <= 500 ? n : 1;
}

/** All non-overlapping occurrences of the phrases (given longest first), ordered by position. */
function findAllPhrases(text: string, phrases: readonly string[]): { phrase: string; index: number }[] {
  return scanPhrases(text, phrases, (p) => p, false).map(({ item, index }) => ({ phrase: item, index }));
}

/** Two colors written together ("Siyah-Kırmızı", "Mavi/Beyaz", "Black&Brass") are one two-tone color. */
function compoundColor(text: string, hits: readonly { phrase: string; index: number }[]): ColorInfo | null {
  for (let i = 0; i + 1 < hits.length; i++) {
    const a = hits[i];
    const b = hits[i + 1];
    if (!a || !b) continue;
    const between = text.slice(a.index + a.phrase.length, b.index);
    if (!/^\s*(?:[-/&+]|ve)\s*$/.test(between)) continue;
    const fa = COLOR_NAME_TO_FAMILY.get(a.phrase);
    const fb = COLOR_NAME_TO_FAMILY.get(b.phrase);
    if (!fa || !fb || fa === fb) continue;
    return { raw: `${a.phrase} ${b.phrase}`, family: [fa, fb].sort().join('+') };
  }
  return null;
}

function toColor(structured: string | null | undefined, detected: string | undefined, compound: ColorInfo | null = null): ColorInfo | null {
  const raw = structured ? normalizeText(structured) : '';
  const hit = findAllPhrases(raw, COLOR_NAMES_LONGEST_FIRST)[0];
  // Trendyol's "color" field can hold the variant's other value ("2 TB", "4", an id): with digits and no colour
  // name it is not a colour, and the title's colour is read instead.
  if (raw && (hit || !/\d/.test(raw))) return { raw, family: hit ? (COLOR_NAME_TO_FAMILY.get(hit.phrase) ?? null) : null };
  if (compound) return compound;
  if (detected) return { raw: detected, family: COLOR_NAME_TO_FAMILY.get(detected) ?? null };
  return null;
}

const cleanWord = (w: string): string => w.replace(/^[([{"'+]+|[)\]}",;.!?:]+$/g, '');

/** Original-case title words whose tokens are among `tokens`, in order, without repeats. */
function wordsOf(title: string, tokens: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const word of title.split(/\s+/)) {
    const clean = cleanWord(word);
    if (!clean || !tokenize(normalizeText(clean)).some((t) => tokens.has(t))) continue;
    const key = fold(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/** The type words as written in the title ("Plaj Şemsiyesi"), if the title contains one of its terms. */
function typeWordsOf(title: string, type: ProductType): string[] {
  const norm = normalizeText(title);
  const term = findPhrase(norm, type.terms, true);
  if (!term) return [];
  const wanted = term.match.split(/\s+/);
  const out: string[] = [];
  for (const word of title.split(/\s+/)) {
    const clean = cleanWord(word);
    if (out.length < wanted.length && wanted.includes(normalizeText(clean))) out.push(clean);
  }
  return out;
}
