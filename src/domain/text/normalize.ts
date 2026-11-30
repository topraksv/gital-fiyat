const LOWER_I: Readonly<Record<string, string>> = { I: 'ı', İ: 'i' };
const FOLD: Readonly<Record<string, string>> = { ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c' };
const UNIT_ALIASES: Readonly<Record<string, string>> = {
  litre: 'lt',
  l: 'lt',
  watt: 'w',
  gr: 'g',
};

/** Turkish-aware lower case: I → ı, İ → i. */
export function trLower(input: string): string {
  return input.replace(/[Iİ]/g, (c) => LOWER_I[c] ?? c).toLowerCase();
}

/** Lower case and strip Turkish diacritics, for comparison only (never for display). */
export function fold(input: string): string {
  return trLower(input)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ışğüöç]/g, (c) => FOLD[c] ?? c);
}

const toDecimal = (n: string): string => n.replace(',', '.');

/** A number with a unit ("12lt", "9lt", "500ml"), where a following "+" is a connector, not "Plus". */
const UNIT_TOKEN = /^\d+(?:[.,]\d+)?(?:lt|l|litre|kg|g|gr|ml|w|cm|mm|gb|tb|adet|li|lu|oz)$/;
const ROMAN: Readonly<Record<string, string>> = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8' };
/** Technical names that keep their number attached. */
const GLUED_KEEP = /^(?:ps|mp|ddr|lpddr|gddr|wifi|usb|hdr|ip|ipx|bt|ax|dts|hdmi|cat|ac|dc|pcie|rtx|gtx|rx|nvme|lte|sata|qi|uv)$/;

/**
 * Folds the text and glues numbers to their units so that "256 GB", "256GB" and
 * "256 Gb" all become "256gb"; dimensions become "80x28x202cm"; inches become "6.3inc".
 */
export function normalizeText(input: string): string {
  // Trademark signs glued to a name: "LiteTM", "Supersonic™".
  let s = fold(input.replace(/([A-Za-zÇĞİÖŞÜçğıöşü]{3,})(?:TM|™|®)(?![A-Za-z])/g, '$1').replace(/[™®©]/g, ' '))
    .replace(/[\u00a0\u2009\u202f\u200b]/g, ' ')
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, '-')
    // "16+1 Litre", "12+12 lt": a bin with two compartments; the capacity is the sum.
    .replace(/(?<![a-z0-9.])(\d{1,3})\s*\+\s*(\d{1,3})\s*(?:litre|lt|l)(?![a-z])/g, (_m, a: string, b: string) => `${Number(a) + Number(b)} lt`)
    // "Galaxy S25+", "Note 10+" → "plus", so the plus model differs from the base model. A plus after a
    // unit or a plain word is a connector ("12 Litre+Deterjan", "Çanta+Kılıf").
    .replace(/(?<![a-z0-9])([a-z]*\d[a-z0-9]*)\+(?=[\s,;)]|$)/g, (_m, model: string) =>
      UNIT_TOKEN.test(model) ? `${model} ` : `${model} plus`,
    )
    // One product word written apart: "Air Fryer" = "Airfryer".
    .replace(/(?<![a-z])air\s*-?\s*fryer/g, 'airfryer')
    // Roman numerals after a model name: "Cloud III" = "Cloud 3".
    .replace(/(?<=[a-z0-9] )(ii|iii|iv|vi|vii|viii)(?![a-z0-9])/g, (r: string) => ROMAN[r] ?? r);

  s = s.replace(
    /(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[x×*]\s*(\d+(?:[.,]\d+)?))?\s*(cm|mm)?(?![a-z0-9])/g,
    (m: string, a: string, b: string, c: string | undefined, unit: string | undefined, offset: number, all: string) =>
      // "6X 12 Parça" is a 6X model with 12 pieces, not 6×12; "2 x 3 kg" is two packs of three kilos.
      !unit && !c && /^\s*'?\s*(?:parca|adet|li|lu|kisilik|vites|jant|telli|rafli)(?![a-z])/.test(all.slice(offset + m.length))
        ? m
        : !unit && !c && /^\s*(?:kg|gr|g|lt|litre|l|ml|cl)(?![a-z])/.test(all.slice(offset + m.length))
          ? `${a} x ${b}`
          : [a, b, c]
            .filter((v): v is string => Boolean(v))
            .map(toDecimal)
            .join('x') + (unit ?? ''),
  );
  s = s.replace(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:"|''|inch|inc)(?![a-z])/g, (_m, n: string) => `${toDecimal(n)}inc`);
  // A model word glued to a size with its unit: "Mug16oz" = "Mug 16oz".
  s = s.replace(/(?<![a-z0-9])([a-z]{2,})(\d+(?:[.,]\d+)?(?:oz|ml|lt|gb|tb|kg|mm|cm))(?![a-z0-9])/g, '$1 $2');
  // "12 Ram" without GB.
  s = s.replace(/(?<![a-z0-9.])(\d{1,2})\s+ram(?![a-z])/g, '$1gb ram');
  // A number inside a model code is not a quantity: "65P8L" is not 8 litres.
  s = s.replace(
    /(?<![a-z]\d*)(\d+(?:[.,]\d+)?)\s*(gb|tb|mb|kg|gr|g|lt|litre|l|ml|w|watt|hz|mah|cm|mm|ms|nits|mp|oz)(?![a-z0-9])/g,
    (_m, n: string, unit: string) => `${toDecimal(n)}${UNIT_ALIASES[unit] ?? unit}`,
  );
  // "Go5" = "Go 5", "GT7" = "GT 7", "Slim3" = "Slim 3": a model word glued to its number. One-letter
  // prefixes stay ("S25", "A16", "M5") and so do technical names ("PS5", "DDR5", "IP67").
  s = s.replace(/(?<![a-z0-9.\-/])([a-z]{2,8})(\d{1,3})(?![a-z0-9.\-/])/g, (m, word: string, n: string) =>
    GLUED_KEEP.test(word) || n.startsWith('0') ? m : `${word} ${n}`,
  );
  // Model codes written with a hyphen: "P-9155" = "P9155", "TP-665" = "TP665". Joined after "Go5" is split, so a
  // short code ("TR-575") stays one word.
  s = s.replace(/(?<![a-z0-9-])([a-z]{1,4})-(\d{2,}[a-z]{0,3})(?![a-z0-9])/g, '$1$2');
  return s.replace(/\s+/g, ' ').trim();
}

/** Splits normalized text into tokens. Hyphen/slash joined words without digits are split. */
export function tokenize(normalized: string): string[] {
  const out: string[] = [];
  for (const raw of normalized.split(/[^a-z0-9.\-/+&']+/)) {
    const t = raw.replace(/^[.\-/+&']+|[.\-/+&']+$/g, '');
    if (!t) continue;
    // Hyphen/slash-joined words are split; a code keeps its parts but drops words joined at either end
    // ("84934931-ess" → "84934931" + "ess", "ktp211-c-beyaz" → "ktp211-c" + "beyaz").
    if (/[-/]/.test(t)) {
      if (!/\d/.test(t)) {
        for (const part of t.split(/[-/]+/)) if (part) out.push(part.replace(/'/g, ''));
        continue;
      }
      const parts = t.split(/([-/]+)/);
      const head: string[] = [];
      const tail: string[] = [];
      while (parts.length > 2 && /^[a-z]{3,}$/.test(parts[0] ?? '')) head.push(parts.shift() ?? '', parts.shift() ?? '');
      while (parts.length > 2 && /^[a-z]{3,}$/.test(parts[parts.length - 1] ?? '')) tail.unshift(parts.pop() ?? '', parts.pop() ?? '');
      for (const w of head.filter((_, i) => i % 2 === 0)) out.push(w);
      out.push(parts.join('').replace(/'/g, ''));
      for (const w of tail.filter((_, i) => i % 2 === 0)) out.push(w);
      continue;
    }
    out.push(t.replace(/'/g, ''));
  }
  return out;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Turkish endings accepted after a keyword: possessive/accusative (telefonu, şemsiyesi) and plural
 * (yolluklar, halıları). Adjective endings (-li, -siz) are not accepted: "kablosuz" is not a "kablo".
 */
const SUFFIX = "(?:'?(?:i|u|si|su|lar|ler|lari|leri))?";
const phraseCache = new Map<string, RegExp>();
/** Final consonants that soften before a vowel suffix (folded text). */
const SOFTENING: Readonly<Record<string, string>> = { k: 'g', p: 'b' };

/** Word-bounded regex for a folded phrase; optionally accepts Turkish noun suffixes. */
export function phraseRegex(phrase: string, withSuffix = false): RegExp {
  const key = `${withSuffix ? 1 : 0}|${phrase}`;
  let re = phraseCache.get(key);
  if (!re) {
    const body = phrase.split(' ').map(escapeRe).join('\\s+');
    // Consonant softening before a vowel suffix: kulaklık → kulaklığı, dolap → dolabı.
    // From the escaped body, not the phrase: only k and p soften, and a phrase's raw letter never reaches the pattern.
    const last = body.slice(-1);
    const soft = withSuffix ? SOFTENING[last] : undefined;
    const full = soft ? `${body.slice(0, -1)}(?:${last}${SUFFIX}|${soft}(?:i|u))` : `${body}${withSuffix ? SUFFIX : ''}`;
    re = new RegExp(`(?<![a-z0-9])${full}(?![a-z0-9])`, 'g');
    phraseCache.set(key, re);
  }
  re.lastIndex = 0;
  return re;
}

const sortedCache = new WeakMap<readonly string[], readonly string[]>();
/** The phrases longest first, sorted once per list. */
function longestFirst(phrases: readonly string[]): readonly string[] {
  let sorted = sortedCache.get(phrases);
  if (!sorted) {
    sorted = [...phrases].sort((a, b) => b.length - a.length);
    sortedCache.set(phrases, sorted);
  }
  return sorted;
}

/**
 * Cheap test before running a phrase's regex: the start of its first word must appear in the text
 * (one letter less, so suffixes and softening still pass: "kulaklık" → "kulakl…").
 */
const prefixCache = new Map<string, string>();
export function mayContain(text: string, phrase: string): boolean {
  let prefix = prefixCache.get(phrase);
  if (prefix === undefined) {
    const space = phrase.indexOf(' ');
    const first = space < 0 ? phrase : phrase.slice(0, space);
    prefix = first.length > 3 ? first.slice(0, -1) : first;
    prefixCache.set(phrase, prefix);
  }
  return text.includes(prefix);
}

/** First match of any phrase (longest phrases tried first). */
export function findPhrase(
  text: string,
  phrases: readonly string[],
  withSuffix = false,
): { phrase: string; index: number; match: string } | null {
  let best: { phrase: string; index: number; match: string } | null = null;
  for (const phrase of longestFirst(phrases)) {
    if (!mayContain(text, phrase)) continue;
    const m = phraseRegex(phrase, withSuffix).exec(text);
    if (m && (best === null || m.index < best.index || (m.index === best.index && phrase.length > best.phrase.length))) {
      best = { phrase, index: m.index, match: m[0] };
    }
  }
  return best;
}

/** Removes every occurrence of the given phrases. */
export function removePhrases(text: string, phrases: readonly string[], withSuffix = false): string {
  let s = text;
  for (const phrase of longestFirst(phrases)) {
    if (mayContain(s, phrase)) s = s.replace(phraseRegex(phrase, withSuffix), ' ');
  }
  return s;
}
