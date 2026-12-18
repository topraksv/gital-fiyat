import { isFluff } from '../dictionaries/descriptors.ts';
import { DISCRIMINATORS } from '../dictionaries/phrases.ts';
import type { Identity } from '../identity/types.ts';
import { fold, normalizeText, tokenize } from '../text/normalize.ts';

export interface SearchQuery {
  readonly text: string;
  /**
   * full    brand + model words (+ type words when the model is short) + main spec
   *         ("Apple iPhone 17 Pro 256 GB", "IKEA MORUM yolluk 80x250"); for a product without a model
   *         name, brand + the words that describe it ("Geseus Sensörlü Çöp Kovası Plastik 12 Litre …")
   * core    the same without the brand
   * relaxed brand + model words (or brand + product type), without the spec, to reach listings that omit it
   * code    manufacturer code, for sources that index codes
   */
  readonly kind: 'full' | 'core' | 'relaxed' | 'code';
}

const GENDER_WORD: Readonly<Record<string, string>> = {
  men: 'Erkek',
  women: 'Kadın',
  boy: 'Erkek Çocuk',
  girl: 'Kız Çocuk',
  kids: 'Çocuk',
  unisex: 'Unisex',
};

/** Words of a query for a product without a model name. Longer queries find fewer, closer results. */
const DESCRIPTIVE_WORDS = 7;

const number = (v: number): string => String(v).replace('.', ',');

function specText(id: Identity): string {
  const a = id.attributes;
  if (a.storageGb !== undefined) return a.storageGb >= 1024 && a.storageGb % 1024 === 0 ? `${a.storageGb / 1024} TB` : `${a.storageGb} GB`;
  if (a.dimensions) {
    // Keep the order as written in the title when possible ("80x250" rather than sorted).
    const written = /(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[x×*]\s*(\d+(?:[.,]\d+)?))?/.exec(id.title);
    return written ? written.slice(1).filter(Boolean).join('x') : a.dimensions;
  }
  if (a.volumeMl !== undefined) return `${number(a.volumeMl)} ml`;
  if (a.capacityLt !== undefined) return `${number(a.capacityLt)} Litre`;
  if (a.capacityKg !== undefined && id.category !== 'phone') return `${number(a.capacityKg)} kg`;
  if (a.screenInch !== undefined && (id.category === 'tv' || id.category === 'monitor')) return `${a.screenInch} inç`;
  if (a.lengthCm !== undefined) return `${number(a.lengthCm)} cm`;
  return '';
}

// A word written twice in a row is once: an unknown brand's place can hold the model word ("kapsül kapsül kahve makinesi").
const join = (...parts: string[]): string =>
  parts
    .join(' ')
    .split(/\s+/)
    .filter((w, i, all) => w && fold(w) !== fold(all[i - 1] ?? ''))
    .join(' ');

/** Up to three words before the first type word, when no brand was recognized. */
function unknownBrandPrefix(id: Identity): string {
  const first = id.typeWords[0];
  if (id.brand || !first) return '';
  const words = id.title.split(/\s+/);
  const at = words.findIndex((w) => fold(w).startsWith(fold(first)));
  return at > 0 ? words.slice(Math.max(0, at - 3), at).join(' ') : '';
}

const cleanWord = (w: string): string => w.replace(/^[([{"'+]+|[)\]}",;.!?:+-]+$/g, '');

/**
 * The title's descriptive words as written ("Sensörlü Çöp Kovası Plastik Deterjan Hazneli"), in title
 * order, without brand, color, sizes, units and marketing words.
 */
function describingWords(id: Identity, limit: number): string[] {
  const wanted = new Set(id.contentTokens.filter((t) => !isFluff(t) && !/\d/.test(t)));
  const brandWords = new Set(id.brand ? tokenize(normalizeText(id.brand.name)) : []);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const word of id.title.split(/\s+/)) {
    const clean = cleanWord(word);
    const tokens = tokenize(normalizeText(clean));
    if (!clean || !tokens.length || tokens.some((t) => brandWords.has(t)) || !tokens.every((t) => wanted.has(t))) continue;
    const key = fold(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

/** Builds search queries from an identity, most specific first. Color is never included. */
export function generateQueries(id: Identity): SearchQuery[] {
  // No known brand: keep the words written before the type ("Form Outdoor" in "Form Outdoor Plaj Şemsiyesi").
  const brand = id.brand && id.brand.source !== 'unverified' ? id.brand.display : unknownBrandPrefix(id);
  const spec = specText(id);
  const gender =
    (id.category === 'clothing' || id.category === 'shoes') && id.attributes.gender ? (GENDER_WORD[id.attributes.gender] ?? '') : '';
  const hasModel = id.keyTokens.some((t) => !DISCRIMINATORS.has(t));

  let candidates: SearchQuery[];
  if (hasModel) {
    const words = id.queryWords.join(' ');
    // Type words help when the model name is short ("MORUM" → "MORUM yolluk").
    const type = id.queryWords.length <= 1 ? id.typeWords.join(' ') : '';
    const brandPart = brand !== '' && fold(words).includes(fold(brand)) ? '' : brand;
    candidates = [
      { kind: 'full', text: join(brandPart, words, type, spec, gender) },
      { kind: 'core', text: join(words, type, spec, gender) },
      { kind: 'relaxed', text: join(brandPart, words, type) },
    ];
  } else {
    // A product without a model name is found by what it is: brand, its descriptive words and size.
    const words = describingWords(id, DESCRIPTIVE_WORDS).join(' ');
    const type = id.typeWords.join(' ');
    candidates = [
      { kind: 'full', text: join(brand, words, spec, gender) },
      { kind: 'core', text: brand ? join(words, spec, gender) : '' },
      { kind: 'relaxed', text: join(brand, type || words, spec) },
    ];
  }

  const longCode = id.longCodes.find((c) => /[a-z]/.test(c) && /\d/.test(c));
  const code = id.codes.apple
    ? `${id.codes.apple.base}${id.codes.apple.region}/A`
    : id.codes.samsung
      ? `SM-${id.codes.samsung.base}`
      : id.codes.style
        ? id.codes.style.raw
        : id.codes.ikea
          ? id.codes.ikea.replace(/^(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3')
          : longCode
            ? longCode.toUpperCase()
            : null;
  if (code) candidates.push({ kind: 'code', text: code });

  const seen = new Set<string>();
  return candidates.filter((q) => {
    const key = fold(q.text);
    if (key.length < 3 || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
