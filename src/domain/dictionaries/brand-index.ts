import { normalizeText, tokenize } from '../text/normalize.ts';
import { MARKET_BRANDS } from './brand-data.ts';
import { BRAND_PHRASES, type BrandEntry } from './brands.ts';
import { TYPE_WORDS } from './categories.ts';
import { COLOR_NAME_TO_FAMILY } from './colors.ts';
import { isCommonEnglish, isCommonTurkish, isFluff, isProductDescriptor } from './descriptors.ts';
import { MATERIAL_PHRASES } from './materials.ts';
import { DISCRIMINATORS, GENDER_TERMS, NOISE_TOKENS, STOPWORDS } from './phrases.ts';

/**
 * Every known brand (the curated list in brands.ts and the brands Akakçe lists in its category filters),
 * indexed by first word so a title is checked word by word instead of phrase by phrase.
 */
interface IndexedBrand {
  readonly tokens: readonly string[];
  readonly entry: BrandEntry;
}

let index: Map<string, IndexedBrand[]> | null = null;
let byName: Map<string, BrandEntry> | null = null;

const GENDER_WORDS = new Set(GENDER_TERMS.map((g) => g.phrase));

/** A word that describes a product rather than naming a brand. */
const isGeneric = (t: string): boolean =>
  isProductDescriptor(t) ||
  TYPE_WORDS.has(t) ||
  MATERIAL_PHRASES[t] !== undefined ||
  COLOR_NAME_TO_FAMILY.has(t) ||
  GENDER_WORDS.has(t) ||
  DISCRIMINATORS.has(t) ||
  isFluff(t) ||
  STOPWORDS.has(t) ||
  NOISE_TOKENS.has(t);

/**
 * Akakçe's filter lists hold real brands and some filter values ("Yuvarlak", "Renk"). A single word that
 * describes products is skipped; an everyday word ("Stanley", "Enjoy") is kept as ambiguous, which
 * means it only counts as the first word of a title.
 */
function marketEntry(display: string): { tokens: string[]; entry: BrandEntry } | null {
  const tokens = tokenize(normalizeText(display));
  /* v8 ignore next -- @preserve a name Akakçe lists with no word in it: none today, a rebuilt list may have one */
  if (tokens.length === 0) return null;
  const name = tokens.join(' ');
  if (tokens.length === 1) {
    const t = tokens[0]!;
    if (t.length < 3 || /^\d+$/.test(t) || isGeneric(t)) return null;
    // An everyday word ("Stanley" is a name in subtitles, "Enjoy" an English verb) is still a brand,
    // but only as the first word of a title.
    return { tokens, entry: { name, display, ambiguous: isCommonTurkish(t) || isCommonEnglish(t) } };
  }
  if (isGeneric(tokens[0]!)) return null;
  const allCommon = tokens.every((t) => isGeneric(t) || isCommonTurkish(t) || isCommonEnglish(t));
  return { tokens, entry: { name, display, ambiguous: allCommon } };
}

function build(): void {
  index = new Map();
  byName = new Map();
  const add = (tokens: readonly string[], entry: BrandEntry) => {
    const first = tokens[0]!;
    const list = index?.get(first) ?? [];
    list.push({ tokens, entry });
    list.sort((a, b) => b.tokens.length - a.tokens.length);
    index?.set(first, list);
  };
  for (const [phrase, entry] of BRAND_PHRASES) {
    add(tokenize(phrase), entry);
    byName.set(tokenize(phrase).join(' '), entry);
  }
  const market = MARKET_BRANDS.split('|')
    .map(marketEntry)
    .filter((found): found is NonNullable<typeof found> => found !== null);
  // Distinctive one-word brands: "Paşabahçe" is only a brand, "Royal" (of "Royal Canin") is also a word.
  const single = new Set(market.filter((f) => f.tokens.length === 1 && !f.entry.ambiguous).map((f) => f.entry.name));
  for (const found of market) {
    if (byName.has(found.entry.name)) continue;
    // "Paşabahçe Timeless", "Paşabahçe Elysia": Akakçe lists a brand's product lines as brands. The brand
    // is the first word; the line stays a model word to compare.
    const head = found.tokens[0]!;
    if (found.tokens.length > 1 && (single.has(head) || (BRAND_PHRASES.has(head) && !BRAND_PHRASES.get(head)?.ambiguous))) continue;
    add(found.tokens, found.entry);
    byName.set(found.entry.name, found.entry);
  }
}

/** The longest known brand that starts at word `i` of the tokens, with its length in words. */
export function brandAt(tokens: readonly string[], i: number): { entry: BrandEntry; length: number } | null {
  if (!index) build();
  for (const candidate of index?.get(tokens[i] ?? '') ?? []) {
    if (candidate.tokens.every((t, k) => tokens[i + k] === t)) return { entry: candidate.entry, length: candidate.tokens.length };
  }
  return null;
}

/** A known brand by its folded name ("royal canin"), for a source's brand field. */
export function brandByName(name: string): BrandEntry | undefined {
  if (!byName) build();
  return byName?.get(tokenize(name).join(' '));
}
