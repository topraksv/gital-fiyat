import { isCommonEnglish, isCommonTurkish, isDescriptor, isFluff, isProductDescriptor, isTypeWord } from '../dictionaries/descriptors.ts';
import { brandAt } from '../dictionaries/brand-index.ts';
import { COLOR_NAME_TO_FAMILY } from '../dictionaries/colors.ts';
import { MATERIAL_PHRASES } from '../dictionaries/materials.ts';
import { DISCRIMINATORS } from '../dictionaries/phrases.ts';
import type { Identity } from '../identity/types.ts';
import { normalizeText, tokenize } from '../text/normalize.ts';
import { alignJoins, contentSimilarity, sameCode, sameWord } from '../text/similarity.ts';
import {
  brandRelation,
  codeDifference,
  hardIdentity,
  kindRelation,
  signalsOf,
  typeRelation,
  type MatchOptions,
  type MatchResult,
  type Reason,
} from './compare.ts';

/**
 * same         the very item: every option both state is equal (one may leave an option unstated)
 * variant      the same product in another option (colour, size, capacity, pack, warranty, condition, edition)
 * other-model  the same brand's other model of the same kind
 * hidden       another brand, another kind, an accessory or a part
 */
export type Group = 'same' | 'variant' | 'other-model' | 'hidden';

export type Axis =
  | 'colour' | 'storage' | 'ram' | 'screen' | 'size' | 'dimensions' | 'length' | 'volume' | 'weight' | 'power'
  | 'case' | 'pack' | 'flavour' | 'set' | 'warranty' | 'condition' | 'gender' | 'refill' | 'cut' | 'spec' | 'code';

export interface Decision extends MatchResult {
  readonly group: Group;
  /** Options that differ (variant). */
  readonly differs: readonly Axis[];
  /** Options the searched product states and this listing does not. */
  readonly unstated: readonly Axis[];
}

const good = (code: string, text: string): Reason => ({ code, text, tone: 'good' });
const bad = (code: string, text: string): Reason => ({ code, text, tone: 'bad' });
const note = (code: string, text: string): Reason => ({ code, text, tone: 'info' });

/**
 * How strongly a word names the model. strong: a number, Pro/Max/Ultra, or a word no dictionary knows
 * ("Polly", "Qrevo"). soft: a foreign everyday word, which model names often are ("Master", "Magic", "Relax")
 * but marketing text is too ("Performance", "Edition"). Turkish descriptions ("derin", "kırışıklık karşıtı")
 * vary between sellers and name nothing.
 */
/** Flavours: one product's options ("Xpress Vanilla" / "Xpress Choco"), not its name. */
const FLAVOURS = new Set([
  'vanilya', 'vanilyali', 'vanilla', 'cikolata', 'cikolatali', 'choco', 'chocolate', 'karamel', 'karamelli', 'caramel',
  'cilek', 'cilekli', 'strawberry', 'muz', 'muzlu', 'banana', 'findik', 'findikli', 'hazelnut', 'mocha', 'nane', 'naneli',
  'limon', 'limonlu', 'lemon', 'portakal', 'portakalli', 'tarcin', 'tarcinli', 'kakao', 'kakaolu', 'cacao', 'coconut',
  'badem', 'bademli', 'almond', 'visne', 'visneli', 'karpuz', 'seftali', 'mango', 'ananas', 'frambuaz', 'yaban mersini',
  // A pet food's or a ready meal's protein is its flavour ("Somonlu" / "Hindi Etli").
  'somon', 'somonlu', 'salmon', 'tavuk', 'tavuklu', 'chicken', 'hindi', 'hindili', 'turkey', 'kuzu', 'kuzulu', 'lamb',
  'biftek', 'biftekli', 'beef', 'ordek', 'ordekli', 'duck', 'tuna',
  // Scents of one line ("Lavanta" / "Okyanus Esintisi").
  'lavanta', 'lavantali', 'lavender', 'gul', 'gullu', 'rose', 'yasemin', 'jasmine', 'misk', 'musk', 'okaliptus', 'sandal',
]);

const YOUNG: ReadonlySet<string> = new Set(['kids', 'baby', 'boy', 'girl']);
const FLAVOURED: ReadonlySet<string> = new Set(['pet', 'beauty', 'home', 'baby']);

// "Balık" alone is any fish ("Somon Balıklı"); "Ton Balıklı" is tuna, while "Ton" alone is a shade.
const flavoursOf = (id: Identity): string[] =>
  id.normTitle.replace(/\bton balik\w*/g, 'tuna').split(' ').filter((w) => FLAVOURS.has(w)).map((w) => w.replace(/(?:li|lu)$/, ''));

function wordStrength(t: string): 'strong' | 'soft' | null {
  if (FLAVOURS.has(t)) return null;
  // A mark such as '07 or a two-letter scrap ("pr" of "L.brown-pr") is not a model word.
  if (/^0\d$/.test(t) || (t.length <= 2 && !/\d/.test(t) && !DISCRIMINATORS.has(t))) return null;
  if (/\d/.test(t) || DISCRIMINATORS.has(t)) return 'strong';
  if (isTypeWord(t) || MATERIAL_PHRASES[t] !== undefined || isFluff(t)) return null;
  if (!isDescriptor(t)) return 'strong';
  return isCommonEnglish(t) && !isCommonTurkish(t) && !isProductDescriptor(t) ? 'soft' : null;
}

/** The words of a whole title a name word may be found among (its parts split at - and /). */
const titleWords = (id: Identity): string[] => {
  const words = [...id.contentTokens, ...id.normTitle.split(' ')];
  return [...words, ...words.flatMap((t) => (/[-/&]/.test(t) ? t.split(/[-/&]+/) : []))];
};

/** Whether `b`'s title writes the word (split or joined differently, or with one typo, still counts). */
export function writes(b: Identity, t: string): boolean {
  const words = titleWords(b);
  if (words.some((u) => sameWord(t, u))) return true;
  // "9" is written as "9W", "4.0" as "4.0'"
  if (/^\d+(?:\.\d+)?$/.test(t) && words.some((u) => u.startsWith(t) && /^[a-z]+$/.test(u.slice(t.length)))) return true;
  // "i.d" is written "I.d.TM"
  if (t.includes('.') && words.some((u) => u.startsWith(`${t}.`))) return true;
  const joined = b.normTitle.replace(/[\s-]+/g, '');
  // Not inside a longer number: "OK004" is not written by "OK0042".
  if (t.length >= 3 && /\d/.test(t) && /[a-z]/.test(t) && joined.split(t).slice(1).some((after) => !/^\d/.test(after))) return true;
  // Two or three of its words written as one ("Proplan" for "Pro Plan", "LCWaikiki").
  const seq = b.normTitle.split(/[\s-]+/);
  return t.length >= 5 && seq.some((u, i) => t.startsWith(u) && (u + (seq[i + 1] ?? '') === t || u + (seq[i + 1] ?? '') + (seq[i + 2] ?? '') === t));
}

/** Units after a number: "8000 DPI", "1000 Mbps", "1100 Lümen" are features, not model numbers. */
const UNIT_WORDS = new Set(['dpi', 'mbps', 'gbps', 'gigabit', 'lumen', 'lumens', 'watt', 'volt', 'mah', 'hz', 'rpm', 'kb', 'mb', 'pa', 'bar', 'lt', 'cm', 'mm', 'kg', 'gr', 'ml']);

const PACK_WORDS = new Set(['paket', 'adet', 'li', 'lu', 'x']);

/** The name words that count, in title order: no number with its unit, no unit, no word that names nothing. */
function names(id: Identity, book = id.productType?.id === 'book'): string[] {
  // A book's title is made of everyday words ("Nutuk", "Geometri"), and each of them names it; its subtitle
  // after a colon or dash, and the author in brackets, are written differently by every seller.
  const raw = book ? tokenize(normalizeText(id.title.split(/[:([]|\s[-–]\s/)[0] ?? '')) : id.nameTokens;
  // "Yüz&Vücut" is two words; a maker's name beside the brand ("Nescafe Nestlé", "Pro Plan Purina") is no model.
  // A book's brand is its publisher: a maker's name in its title is a word of it ("Atomic Habits").
  const t = raw.flatMap((w) => w.split('&')).filter((w, i, all) => w && (book || !brandAt(all, i)));
  // A count of the pack ("1 Paket", "x 10", "3x Maxtra") is its own axis, not a model number.
  const count = (w: string, i: number) => /^\d{1,2}x?$/.test(w) && (/x$/.test(w) || PACK_WORDS.has(t[i + 1] ?? '') || t[i - 1] === 'x');
  return t.filter(
    (w, i) =>
      !UNIT_WORDS.has(w) && !PACK_WORDS.has(w) && !count(w, i) && !(/^\d+(?:[.,]\d+)?$/.test(w) && UNIT_WORDS.has(t[i + 1] ?? '')) && (book ? w.length > 2 : wordStrength(w) !== null),
  );
}

/**
 * How many of the search's listings that name the product's brand or opening word also write each of its name
 * words. A word almost none of them write ("Odunsu", "Advlacivert") is the store page's own description, not the
 * model's name, and is not asked of every listing.
 */
export function nameShares(ref: Identity, pool: readonly Identity[]): ReadonlyMap<string, number> {
  const words = names(ref);
  const anchors = [...(ref.brand ? [ref.brand.name] : []), ...words.slice(0, 1)];
  const near = pool.filter((id) => anchors.some((a) => id.normTitle.includes(a)));
  const shares = new Map<string, number>();
  if (near.length < 8) return shares;
  for (const w of words) shares.set(w, near.filter((id) => writes(id, w)).length / near.length);
  return shares;
}

/** A model code: letters and digits in one word ("AX55", "A156", "633x"), not a size ("2TB") or a mark. */
const isCode = (t: string): boolean => t.length >= 3 && /\d/.test(t) && /[a-z]/.test(t) && !UNIT_WORDS.has(t.replace(/^[\d.]+/, ''));

/** Below this share of the listings around it, a word of the searched title is its page's own text. */
const RARE_WORD = 0.1;
/**
 * Above this share, an everyday English word is part of the name: "Crib" of "Samba Crib", "Lift" of "Chuck
 * Taylor Allstar Lift", written by a fifth of a search that is mostly the line's other models.
 */
const COMMON_WORD = 0.15;

/** A model name is written first: its opening words decide, a feature list after them does not. */
const MODEL_SPAN = 4;

const SHADES = new Set(['acik', 'koyu', 'parlak', 'pastel']);
const isColourWord = (w: string): boolean => SHADES.has(w) || COLOR_NAME_TO_FAMILY.has(w) || COLOR_NAME_TO_FAMILY.has(w.replace(/(?:si|i)$/, ''));

/**
 * Words a colour name stands next to are that colour's own name: a maker's shade or fabric ("Knisa açık bej",
 * "Prusya mavisi", "Plum Copper"), not a model.
 */
function colourPhrases(id: Identity): Set<string> {
  const words = id.normTitle.split(/[\s/-]+/).filter(Boolean);
  const found = new Set<string>();
  words.forEach((w, i) => {
    if (!isColourWord(w)) return;
    for (const j of [i - 1, i + 1]) {
      const near = words[j];
      if (near && !isColourWord(near) && !/\d/.test(near) && !DISCRIMINATORS.has(near)) found.add(near);
    }
  });
  return found;
}

/**
 * Model-name words of each side the other does not write. The searched product's strong words among its first
 * MODEL_SPAN name words must be in the listing. The listing's own words count where a model name is: among
 * its first MODEL_SPAN, or right after the words both write ("Polly Magic Relax", "S10 FE+"); further on they
 * are sales text ("… Performance Mouse"). A soft word counts only right after or among the shared ones.
 */
function nameDifference(ref: Identity, cand: Identity, shares: ReadonlyMap<string, number>): { missing: string[]; extra: string[]; colourName: string[] } {
  const book = ref.productType?.id === 'book';
  const strength = (t: string) => (book ? 'strong' : wordStrength(t));
  const refNames = names(ref, book);
  // After a model code both write ("Archer AX55", "633x"), the searched title lists features ("Dual Band
  // Wi-Fi 6", "UHS-I U3"); only an edition word there still names the model ("S24 Ultra").
  const code = refNames.findIndex((t) => isCode(t) && writes(cand, t));
  const missing = refNames.filter(
    (t, i) =>
      (code < 0 || i <= code || DISCRIMINATORS.has(t)) &&
      (i < MODEL_SPAN || ref.digitTokens.includes(t)) &&
      // An everyday English word is the model's name when enough listings around write it ("MX Master").
      // The word right after the brand is the model's name even when the search found mostly the brand's
      // other models ("Emsan Belen" among Emsan's Cemre and Crystal sets).
      (strength(t) === 'strong' ? i === 0 || (shares.get(t) ?? 1) >= RARE_WORD : (shares.get(t) ?? 0) >= COMMON_WORD) &&
      !writes(cand, t),
  );
  const own = names(cand, book);
  // A code the searched title does not write at all is the listing's code for it ("Korkmaz A156 Turbo").
  const refHasCode = ref.longCodes.length > 0 || refNames.some(isCode);
  const colourNames = colourPhrases(cand);
  const shared = own.map((t) => writes(ref, t));
  const last = shared.lastIndexOf(true);
  const first = shared.indexOf(true);
  // The searched product names its colour and the listing names none it knows: what the listing writes after
  // every shared word, where the searched one writes its colour, is the listing's colour ("iPhone 18 Pro 2TB
  // Glacier", "… Ayakkabısı 125346 Tpe"). An edition word there is still a model ("Pro Max").
  // Only one or two words that end the title count: a longer tail is a description, not a colour.
  const tail = last >= 0 ? own.slice(last + 1) : [];
  const ending = cand.normTitle.split(' ').slice(-3);
  const colourName =
    ref.color && !cand.color && tail.length > 0 && tail.length <= 2 && tail.every((t) => !/\d/.test(t) && !DISCRIMINATORS.has(t) && ending.includes(t)) ? tail : [];
  const extra = own.filter((t, i) => {
    if (shared[i] || colourName.includes(t)) return false;
    // A seller's name before a book's title ("Brf Store Atomic Habits") is not part of it.
    if (book && i < first) return false;
    if (colourNames.has(t)) return false;
    if (!refHasCode && isCode(t)) return false;
    if (strength(t) === 'strong') return i < MODEL_SPAN || i <= last + 1;
    return i <= last + 1;
  });
  return { missing, extra, colourName };
}

/** Pro+ is not Pro, S25 is not S24: the model numbers both write must be the same. */
function numberConflict(ref: Identity, cand: Identity): boolean {
  const a = ref.digitTokens.filter((t) => wordStrength(t) === 'strong');
  const b = cand.digitTokens.filter((t) => wordStrength(t) === 'strong');
  if (!a.length || !b.length) return false;
  return !a.some((t) => writes(cand, t)) && !b.some((t) => writes(ref, t));
}

const compact = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * A maker's style code ("CW2288-111") against another code the listing writes ("FZ4353100"): another article
 * of the line (a colourway, a women's or kids' cut), so not the very item, though its name is the same.
 */
function otherStyle(ref: Identity, cand: Identity): boolean {
  const codes = (id: Identity) => [...id.longCodes, ...(id.codes.style ? [id.codes.style.raw] : [])].map(compact);
  const differs = (a: Identity, b: Identity) => {
    const base = a.codes.style ? compact(a.codes.style.base) : null;
    const theirs = codes(b);
    return base !== null && theirs.length > 0 && !theirs.some((c) => c.startsWith(base));
  };
  return differs(ref, cand) || differs(cand, ref);
}

type Family =
  | { readonly family: true; readonly evidence: string; readonly codeVariant: boolean; readonly otherKind?: boolean; readonly colourName?: boolean; readonly group?: boolean }
  | { readonly family: false; readonly why: Reason };

function family(ref: Identity, cand: Identity, shares: ReadonlyMap<string, number>): Family {
  const hard = hardIdentity(ref, cand);
  if (hard.kind === 'same') return { family: true, evidence: hard.reason.text, codeVariant: !hard.variantSame };
  if (hard.kind === 'conflict') return { family: false, why: hard.reason };
  if (codeDifference(ref, cand) === 'model') return { family: false, why: bad('model-code', 'Model kodu farklı') };
  if (numberConflict(ref, cand)) {
    return { family: false, why: bad('model-number', `Model numarası farklı (${cand.digitTokens.join(' ')} ↔ ${ref.digitTokens.join(' ')})`) };
  }
  if (names(ref).length) {
    const { missing, extra, colourName } = nameDifference(ref, cand, shares);
    if (missing.length) return { family: false, why: bad('name', `Model adında eksik: ${missing.join(' ')}`) };
    // Not one of its name words is written: nothing says it is that product ("Yüksek Kalite Ekstra Yumuşak …").
    if (!names(ref).some((t) => writes(cand, t))) return { family: false, why: bad('name', `Model adı yazmıyor: ${names(ref).slice(0, MODEL_SPAN).join(' ')}`) };
    if (extra.length) return { family: false, why: bad('name', `Model adında fazladan: ${extra.join(' ')}`) };
    return {
      family: true,
      evidence: `Model adı aynı: ${(ref.productType?.id === 'book' ? names(ref) : ref.nameTokens).join(' ')}`,
      codeVariant: codeDifference(ref, cand) === 'variant' || otherStyle(ref, cand),
      colourName: colourName.length > 0,
    };
  }
  // No model name, but the brand and kind are the same ("Pro Plan Kısırlaştırılmış Somonlu Kedi Maması"): the
  // listing is that product unless it names a model of its own where a model name stands ("Pro Plan Kitten").
  if (brandRelation(ref, cand).rel === 'same' && kindRelation(ref, cand) === 'same') {
    if (ref.longCodes.length && cand.longCodes.length && !ref.longCodes.some((c) => cand.longCodes.some((d) => sameCode(c, d)))) {
      return { family: false, why: bad('model-code', `Model kodu farklı (${cand.longCodes.join(' ')} ↔ ${ref.longCodes.join(' ')})`) };
    }
    const { extra } = nameDifference(ref, cand, shares);
    if (extra.length) return { family: false, why: bad('name', `Model adında fazladan: ${extra.join(' ')}`) };
    // Its description says something else in place of the searched one's ("Hindi Etli" for "Somonlu"): another
    // option of the line, not the very item.
    const unsaid = (a: Identity, b: Identity) => a.nameTokens.filter((t) => !/\d/.test(t) && !writes(b, t));
    const [mine, theirs] = [unsaid(ref, cand), unsaid(cand, ref)];
    // Each "with" of its own in place of the other's ("İçi Astarlı" for "İçi Kürklü", "Düğmeli" for "Kuşaklı")
    // is another model of the brand's; a seller's own description ("Comfort", "Klasik") is not.
    // Each its own "with" ("İçi Astarlı" for "İçi Kürklü", "Düğmeli" for "Kuşaklı"), or each its own kind ("Kopya
    // Kalemi" for "Karton Boya Kalemi") is another product of the brand's; a seller's description ("Comfort",
    // "Klasik", "Rahat"), a flavour or a colour in its place is not.
    const usable = (t: string) => !isFluff(t) && !FLAVOURS.has(t) && !isColourWord(t);
    const feature = (t: string) => usable(t) && t.length >= 5 && /(?:li|lu)$/.test(t);
    const kind = (t: string) => usable(t) && !isProductDescriptor(t);
    for (const own of [feature, kind]) {
      if (mine.some(own) && theirs.some(own)) return { family: false, why: bad('name', `Ürün tanımı başka: ${theirs.filter(own).join(' ')}`) };
    }
    return { family: true, evidence: 'Marka ve ürün türü aynı', codeVariant: codeDifference(ref, cand) === 'variant', otherKind: mine.length > 0 && theirs.length > 0 };
  }
  // No model name ("Buharlı Temizleyici", "Plaj Şemsiyesi"): the whole titles must say the same.
  if (sameTitles(ref, cand)) return { family: true, evidence: 'Başlıklar aynı', codeVariant: false };
  return { family: false, why: bad('content', 'Başlıklar farklı ürün anlatıyor') };
}

const ALL_WORDS = 0.95;
function sameTitles(ref: Identity, cand: Identity, recall = 0.8): boolean {
  const [a, b] = alignJoins(ref.contentTokens, cand.contentTokens);
  const content = contentSimilarity(a, b, new Set(ref.tailTokens), new Set(cand.tailTokens), 0);
  return content.recall >= recall && content.precision >= 0.7;
}

/**
 * Several books sold as one: a set named so ("2 Books Collection Set", "5 Kitap Set"), or titles joined by "&"
 * where one of them is not the searched book's ("The Power of Habit & Atomic Habits"); an "&" inside the
 * searched book's own subtitle is not.
 */
function bookSet(ref: Identity, cand: Identity): boolean {
  // The set's name is often after a colon, which the title proper leaves out.
  if (/\b\d+ (?:books?|kitap(?:lik)?) (?:collection )?(?:set|seti|box)\b/.test(cand.contentTokens.join(' '))) return true;
  const parts = (cand.normTitle.split(/[:(]/)[0] ?? '').split(/\s&\s/).map((p) => p.trim().split(' '));
  return parts.length > 1 && parts.some((p) => p.length >= 2 && p.filter((w) => writes(ref, w)).length * 2 < p.length);
}

const NUMERIC: readonly [keyof Identity['attributes'], Axis, number][] = [
  ['storageGb', 'storage', 0],
  ['ramGb', 'ram', 0],
  ['screenInch', 'screen', 0.6],
  ['capacityKg', 'weight', 0],
  ['capacityLt', 'volume', 0],
  ['volumeMl', 'volume', 0],
  ['powerW', 'power', 0],
  ['caseMm', 'case', 0],
  ['lengthCm', 'length', 0],
  ['dimensions', 'dimensions', 0],
  ['size', 'size', 0],
];

const AXIS_LABEL: Readonly<Record<Axis, string>> = {
  colour: 'renk', storage: 'depolama', ram: 'RAM', screen: 'ekran', size: 'beden/numara', dimensions: 'ölçü', length: 'uzunluk',
  volume: 'hacim', weight: 'ağırlık', power: 'güç', case: 'kasa', pack: 'paket adedi', set: 'set içeriği', warranty: 'garanti',
  condition: 'durum', flavour: 'aroma', gender: 'cinsiyet/yaş', refill: 'yedek dolum', cut: 'boy/kesim', spec: 'özellik', code: 'varyant kodu',
};

/**
 * Colours are equal when written the same, or as names of one family (Burgundy = Bordo). A name the dictionary
 * does not know ("Sorgül Buğdayı", "Kahve") is still a colour: against another name it differs, unless one
 * contains the other ("Kahve" / "Kahverengi").
 */
function colourState(ref: Identity, cand: Identity): 'equal' | 'differs' | 'unknown' {
  const a = ref.color;
  const b = cand.color;
  if (!a) return 'equal';
  if (!b) {
    if (cand.imageColor && a.family) return cand.imageColor === a.family ? 'equal' : 'differs';
    // A name the dictionary does not know is read from the searched page alone: a listing writing it states it.
    const at = cand.normTitle.indexOf(a.raw);
    const word = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);
    return at >= 0 && !word(cand.normTitle[at - 1]) && !word(cand.normTitle[at + a.raw.length]) ? 'equal' : 'unknown';
  }
  if (a.raw === b.raw) return 'equal';
  if (a.family && b.family) return a.family === b.family ? 'equal' : 'differs';
  const head = (raw: string) => raw.split(' ')[0] ?? raw;
  return a.raw.includes(head(b.raw)) || b.raw.includes(head(a.raw)) ? 'equal' : 'differs';
}

function compareAxes(ref: Identity, cand: Identity, options: MatchOptions, codeVariant: boolean): { differs: Axis[]; unstated: Axis[] } {
  const differs = new Set<Axis>();
  const unstated = new Set<Axis>();
  const color = colourState(ref, cand);
  if (color === 'differs' && !options.ignoreColor) differs.add('colour');
  else if (color === 'unknown' && !options.ignoreColor) unstated.add('colour');
  for (const [field, axis, tolerance] of NUMERIC) {
    const a = ref.attributes[field];
    const b = cand.attributes[field];
    if (a === undefined) continue;
    if (b === undefined) {
      unstated.add(axis);
      continue;
    }
    const equal = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= tolerance : a === b;
    if (!equal && !(axis === 'size' && options.ignoreSize)) differs.add(axis);
  }
  for (const [noun, value] of Object.entries(ref.attributes.specs ?? {})) {
    const other = cand.attributes.specs?.[noun];
    if (other !== undefined && other !== value) differs.add('spec');
  }
  const ga = ref.attributes.gender;
  const gb = cand.attributes.gender;
  if (ga && gb && ga !== gb && ga !== 'unisex' && gb !== 'unisex') differs.add('gender');
  // A child's or a young pet's version of a product that names no age is another version of it.
  else if (!ga && gb && YOUNG.has(gb)) differs.add('gender');
  if (ref.packCount !== cand.packCount) differs.add('pack');
  // Only what is eaten, smelt or put on has a flavour or a scent: "Rose Gold" is a phone's colour, "Gül Kurusu" a
  // jumper's.
  const tasted = ref.category === null || FLAVOURED.has(ref.category);
  const fa = tasted ? flavoursOf(ref) : [];
  const fb = tasted ? flavoursOf(cand) : [];
  // Salmon is not salmon and tuna: every flavour one writes, the other writes too.
  if (fa.length && fb.length && (fa.some((f) => !fb.includes(f)) || fb.some((f) => !fa.includes(f)))) differs.add('flavour');
  else if (fa.length && !fb.length) unstated.add('flavour');
  if (Boolean(ref.attributes.refill) !== Boolean(cand.attributes.refill)) differs.add('refill');
  const cutA = new Set(ref.cutWords);
  const cutB = new Set(cand.cutWords);
  if ([...cutA].some((w) => !cutB.has(w)) || [...cutB].some((w) => !cutA.has(w))) differs.add('cut');
  if (ref.warranty !== 'unknown' && cand.warranty !== 'unknown' && ref.warranty !== cand.warranty) {
    if (!(options.acceptImporter && cand.warranty === 'importer')) differs.add('warranty');
  } else if (ref.warranty !== 'unknown' && cand.warranty === 'unknown') unstated.add('warranty');
  if (ref.condition !== cand.condition && !(options.acceptRefurbished && cand.condition === 'refurbished')) differs.add('condition');
  // A store's listing of a book carries no category, so it is read as a book because the searched one is.
  const books = ref.productType?.id === 'book' && bookSet(ref, cand);
  if (typeRelation(ref, cand) === 'related' || ref.bundle !== cand.bundle || books) differs.add('set');
  if (codeVariant && !differs.size) differs.add('code');
  return { differs: [...differs], unstated: [...unstated] };
}

function result(group: Group, reasons: Reason[], ref: Identity, cand: Identity, differs: Axis[] = [], unstated: Axis[] = []): Decision {
  const score = group === 'same' ? (unstated.length ? 96 : 100) : group === 'variant' ? Math.max(75, 92 - 4 * differs.length) : group === 'other-model' ? 30 : 0;
  const band = group === 'same' ? 'same' : group === 'variant' ? 'near' : group === 'other-model' ? 'weak' : 'unrelated';
  const relation = group === 'same' ? 'same' : group === 'variant' ? 'variant' : group === 'other-model' ? 'similar' : 'other-type';
  return {
    group,
    differs,
    unstated,
    score,
    band,
    relation,
    sameProduct: group === 'same' || group === 'variant',
    confidence: group === 'same' && !unstated.length ? 'high' : 'medium',
    reasons,
    // Orders a group's listings by how much of the title they share.
    signals: signalsOf(ref, cand, group === 'hidden' ? null : contentSimilarity(...alignJoins(ref.contentTokens, cand.contentTokens), new Set(ref.tailTokens), new Set(cand.tailTokens), 0), null),
  };
}

/**
 * Decides, in order, what a listing is to the searched product: its role (product or accessory), its brand,
 * its kind, its model (code, then model name), and last its options. The first step that tells them apart
 * ends the decision; nothing is weighed against anything else.
 */
export function decide(ref: Identity, cand: Identity, options: MatchOptions = {}, shares: ReadonlyMap<string, number> = new Map()): Decision {
  const reasons: Reason[] = [];
  const gtin = Boolean(ref.codes.gtin && ref.codes.gtin === cand.codes.gtin);
  if (!gtin && ref.isAccessory !== cand.isAccessory) {
    return result('hidden', [bad('accessory', cand.isAccessory ? 'Aksesuar ya da yedek parça' : 'Aranan bir aksesuar, bu değil')], ref, cand);
  }
  const brand = brandRelation(ref, cand);
  if (!gtin && brand.rel === 'different') {
    return result('hidden', [bad('brand', `Marka farklı (${cand.brand?.display} ↔ ${ref.brand?.display})`)], ref, cand);
  }
  const kind = kindRelation(ref, cand);
  // Only two dictionary types tell kinds apart for sure; a head noun guessed from a long title ("… ilham alarak")
  // does not.
  if (!gtin && typeRelation(ref, cand) === 'different') {
    return result('hidden', [bad('type', `Ürün türü farklı (${cand.productType?.label ?? cand.head ?? '?'} ↔ ${ref.productType?.label ?? ref.head ?? '?'})`)], ref, cand);
  }
  // A listing with no brand of its own is not the branded product searched for ("Kalın Poli Taban … Bot"),
  // unless it writes every word of the searched title but the brand (a seller that left the brand out).
  const grouped = !gtin && Boolean(cand.groupConfirmed);
  if (!gtin && !grouped && ref.brand?.verified && !cand.brand && brand.rel !== 'same' && !(sameTitles(ref, cand, ALL_WORDS) && !nameDifference(ref, cand, shares).extra.length)) {
    return result('hidden', [bad('brand', `Marka yazmıyor (${ref.brand.display} aranıyor)`)], ref, cand);
  }
  // Another type of one group ("komodin" for "çalışma masası" in one furniture line) is another product, though its
  // line's name is the same. Not when the two names share a word ("Masa" / "Çalışma masası") or a title writes the
  // other's type too ("Vitrin, Kitaplık"): that is one product named two ways.
  const namesType = (a: Identity, b: Identity) => (b.productType?.terms ?? []).some((t) => ` ${a.normTitle} `.includes(` ${t} `));
  const otherType = !gtin && kindRelation(ref, cand) === 'different' && typeRelation(ref, cand) === 'related' && !namesType(ref, cand) && !namesType(cand, ref);
  let f: Family = gtin ? { family: true, evidence: 'Barkod aynı', codeVariant: false } : otherType ? { family: false, why: bad('type', `Ürün türü başka (${cand.productType?.label} ↔ ${ref.productType?.label})`) } : family(ref, cand, shares);
  // A seller row of a comparison site's page that is the very item: the site grouped it there, though its own
  // title may not say enough. Its options are still read from its title. The site is not named to the owner.
  // Its wording is overruled, a model code or number that differs is not: sites group wrongly too.
  if (!f.family && grouped && f.why.code !== 'model-code' && f.why.code !== 'model-number') f = { family: true, evidence: 'Aynı ürün sayfasında listeleniyor', codeVariant: false, group: true };
  if (!f.family) {
    reasons.push(f.why);
    if (brand.rel === 'same' && (kind === 'same' || kind === 'related')) return result('other-model', reasons, ref, cand);
    return result('hidden', reasons, ref, cand);
  }
  reasons.push(good(f.group ? 'group' : 'family', f.evidence));
  const axes = compareAxes(ref, cand, options, f.codeVariant);
  const differs = f.colourName && !options.ignoreColor && !axes.differs.includes('colour') ? ['colour' as const, ...axes.differs.filter((a) => a !== 'code')] : axes.differs;
  const unstated = f.colourName ? axes.unstated.filter((a) => a !== 'colour') : axes.unstated;
  if (f.otherKind && !differs.includes('spec')) differs.push('spec');
  // Each reason is its own line in the panel.
  const label = (axis: Axis) => AXIS_LABEL[axis].charAt(0).toLocaleUpperCase('tr') + AXIS_LABEL[axis].slice(1);
  for (const axis of differs) reasons.push(bad(axis, `${label(axis)} farklı`));
  for (const axis of unstated) reasons.push(note(`${axis}-unstated`, `${label(axis)} yazmıyor`));
  return result(differs.length ? 'variant' : 'same', reasons, ref, cand, differs, unstated);
}
