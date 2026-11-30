import { SERIES_PHRASES } from './brands.ts';
import { SERIES_TYPE, TYPE_WORDS } from './categories.ts';
import { MATERIAL_PHRASES } from './materials.ts';
import { COMMON_EN, COMMON_TR } from './lexicon-data.ts';
import { DISCRIMINATORS } from './phrases.ts';

/**
 * A title is made of identifiers (MORUM, Soundcore, 17, S25) and descriptors (iç, dış, mekan,
 * dikdörtgen, kablosuz). Two listings of the same product share their identifiers; descriptors vary
 * from seller to seller. Words in common Turkish/English usage, e-commerce descriptors and words with
 * descriptive Turkish suffixes are descriptors; everything else is an identifier.
 */

/** E-commerce words that the subtitle-based word list misses. */
const ECOMMERCE_DESCRIPTORS = [
  'katlanabilir', 'ayarlanabilir', 'yikanabilir', 'tasinabilir', 'dokuma', 'dikdortgen', 'kare', 'yuvarlak',
  'oval', 'kaymaz', 'hediyeli', 'ozel', 'lux', 'luks', 'set', 'takim', 'pratik', 'dayanikli', 'gecirmez',
  'ince', 'kalin', 'buyuk', 'kucuk', 'orta', 'boy', 'pamuk', 'pamuklu', 'keten', 'polyester', 'polyamid',
  'akrilik', 'yun', 'ipek', 'deri', 'suni', 'sentetik', 'lif', 'lifler', 'lifli', 'ahsap', 'mdf', 'metal',
  'celik', 'paslanmaz', 'aluminyum', 'plastik', 'seramik', 'porselen', 'granit', 'dokum', 'teflon',
  'silikon', 'kumas', 'kadife', 'saten', 'hasir', 'bambu', 'ic', 'dis', 'mekan', 'bahce', 'balkon', 'teras',
  'plaj', 'kamp', 'outdoor', 'indoor', 'ofis', 'mutfak', 'banyo', 'salon', 'odasi', 'uv', 'korumali',
  'yalitimli', 'kablolu', 'kablosuz', 'wireless', 'bluetooth', 'akilli', 'dijital', 'elektrikli', 'sarjli',
  'pilli', 'otomatik', 'manuel', 'portatif', 'kompakt', 'hafif', 'pratik', 'premium', 'orijinal', 'yeni',
  'sezon', 'model', 'renkli', 'desenli', 'duz', 'cizgili', 'baskili', 'nakisli', 'fermuarli', 'kapsonlu',
  'regular', 'slim', 'fit', 'oversize', 'relaxed', 'basic', 'klasik', 'modern', 'retro', 'vintage', 'tasima',
  'kullanim', 'kullanima', 'uygun', 'adet', 'li', 'lu', 'parca', 'parcali', 'cift', 'tek', 'kisilik', 'kisi',
  'hd', 'fhd', 'uhd', 'oyuncu', 'gaming', 'profesyonel', 'ev', 'ofis', 'cocuk', 'bebek', 'unisex', 'oled', 'qled',
  'led', 'lcd', 'amoled', 'headset', 'oyun', 'waterproof', 'gecirmez', 'termo', 'yetiskin', 'kisirlastirilmis', 'kisir',
  'sensorlu', 'sensor', 'pedalli', 'teleskopik', 'rayli', 'hazneli', 'bolmeli', 'kapakli', 'kapaksiz', 'tekerlekli',
  'sikmali', 'katlanir', 'surround', 'mikrofon', 'pivot', 'flat', 'curved', 'kavisli', 'monitoru', 'standart',
  'induksiyon', 'difuzyon', 'yapismaz', 'kaplama', 'vakumlu', 'sisme', 'kapusonlu', 'kisa', 'uzun', 'kollu', 'yaka',
  'dik', 'bilekli', 'dusuk', 'yuruyus', 'kosu', 'gunluk', 'trekking', 'sehir', 'dag', 'yol', 'yaris', 'gezi', 'kuru', 'bakim',
  // Patterns, like colours, are options of a garment, not its name.
  'ekose', 'kareli', 'puantiyeli', 'leopar', 'kamuflaj', 'zebra', 'etnik', 'geometrik', 'cicekli', 'floral', 'jakarli',
  'intel', 'amd', 'nvidia', 'geforce', 'radeon', 'snapdragon', 'mediatek', 'helio', 'dimensity', 'exynos',
];

/** Marketing words: they say nothing about which product it is. */
const FLUFF = new Set([
  'yeni', 'orijinal', 'orjinal', 'kaliteli', 'kalite', 'ozel', 'sik', 'pratik', 'kullanisli', 'dayanikli', 'ergonomik',
  'modern', 'luks', 'lux', 'premium', 'super', 'mukemmel', 'harika', 'ideal', 'guzel', 'cok', 'amacli', 'fonksiyonlu',
  'tasarim', 'tasarimli', 'trend', 'populer', 'ucuz', 'firsat', 'kampanya', 'indirimli', 'hizli', 'kargo', 'ucretsiz',
  'ithal', 'yerli', 'uretim', 'marka', 'model', 'urun', 'otomatik', 'yuksek', 'ekstra', 'extra',
  'kolay', 'temizlenebilir', 'kullanim', 'kullanima', 'uygun', 'saglam', 'hijyenik', 'sessiz', 'yumusak', 'konforlu',
  'nesil', 'stil', 'sezon', 'koleksiyon', 'hediyelik', 'set', 'seti', 'takim', 'adet', 'parca', 'li', 'lu',
  'malzeme', 'malzemeli', 'konforlu', 'comfort', 'kolaylik', 'kolayligi', 'kolayligiyla', 'kalitede', 'etkili', 'karsi', 'karsiti', 'ozelligi', 'ozellikli',
  // Words that end brand names ("Rovigo Home", "Misda Store").
  'home', 'store', 'shop', 'design', 'life', 'living', 'concept', 'collection', 'dekor', 'decor', 'official', 'boy', 'ticaret',
]);

/** Built on first use: the word list is large and most bundles (the page script) never need it. */
let commonTr: ReadonlySet<string> | null = null;
let commonEn: ReadonlySet<string> | null = null;
export const isCommonTurkish = (token: string): boolean => (commonTr ??= new Set(COMMON_TR.split(' '))).has(token);
export const isCommonEnglish = (token: string): boolean => (commonEn ??= new Set(COMMON_EN.split(' '))).has(token);
const isCommon = (token: string): boolean => isCommonTurkish(token) || isCommonEnglish(token);
const CURATED = new Set(ECOMMERCE_DESCRIPTORS);
/** Turkish adjective endings: -li/-lu (with), -siz/-suz (without), -abilir/-ebilir (can be), -maz/-mez (does not). */
const DESCRIPTIVE_SUFFIX = /(?:li|lu|siz|suz|abilir|ebilir|maz|mez)$/;

/** Product-line words that are common English words or names but identify a product ("billy", "galaxy"). */
const FORCED_IDENTIFIERS = new Set(
  [...SERIES_PHRASES.keys(), ...Object.keys(SERIES_TYPE)]
    .flatMap((phrase) => phrase.split(' '))
    .filter((w) => !ECOMMERCE_DESCRIPTORS.includes(w)),
);

/**
 * A word that is only "common" because it is in everyday use (a name or an English word such as
 * "Wayne", "One", "Excellence"), not an e-commerce description or a word with a descriptive suffix.
 * Right after the brand, such a word is usually the model name.
 */
export function isPlainCommonWord(token: string): boolean {
  if (/\d/.test(token) || token.length < 2) return false;
  return isCommon(token) && !CURATED.has(token) && !FLUFF.has(token) && !DESCRIPTIVE_SUFFIX.test(token);
}

/** An e-commerce description or a word with a descriptive suffix (not merely an everyday word). */
export function isProductDescriptor(token: string): boolean {
  return CURATED.has(token) || (token.length >= 5 && DESCRIPTIVE_SUFFIX.test(token));
}

export function isDescriptor(token: string): boolean {
  if (/\d/.test(token)) return false;
  if (DISCRIMINATORS.has(token) || FORCED_IDENTIFIERS.has(token)) return false;
  if (CURATED.has(token) || isCommon(token)) return true;
  // An everyday word in the plural or with a case ending is still everyday ("Kuru Ciltler İçin", "Kedilere").
  const stem = token.replace(/(?:lar|ler)(?:i|in|a|e|da|de|dan|den)?$/, '');
  if (stem !== token && stem.length >= 3 && isCommon(stem)) return true;
  return token.length >= 5 && DESCRIPTIVE_SUFFIX.test(token);
}

/** Light Turkish stemming, for matching only: kovası → kova, kulaklığı → kulaklık, yollukları → yolluk. */
export function stemTr(token: string): string {
  if (token.length < 4 || /\d/.test(token)) return token;
  // Plural and possessive, then the case endings sellers write ("Kepeğe Karşı", "Saçlardan", "Kediye").
  for (const suffix of ['lari', 'leri', 'lar', 'ler', 'den', 'dan', 'ten', 'tan', 'si', 'su', 'ye', 'ya', 'yi', 'yu', 'i', 'u', 'e', 'a']) {
    if (!token.endsWith(suffix) || token.length - suffix.length < 3) continue;
    // A one-letter dative (-e/-a) only on longer words: "kova" is a word, "kepeğe" is "kepek" + e.
    if ((suffix === 'e' || suffix === 'a') && token.length < 5) continue;
    const base = token.slice(0, -suffix.length);
    if (suffix.length > 1) return base;
    return base.endsWith('g') ? `${base.slice(0, -1)}k` : base.endsWith('b') ? `${base.slice(0, -1)}p` : base;
  }
  return token;
}

export const isFluff = (token: string): boolean => FLUFF.has(token);
export const isTypeWord = (token: string): boolean => TYPE_WORDS.has(token) || TYPE_WORDS.has(stemTr(token));

/**
 * Weight of a title word in the full-title comparison. Numbers and model names decide most, the kind
 * of product next, descriptions less, marketing words hardly at all.
 */
export function contentWeight(token: string): number {
  if (/\d/.test(token)) return 2.5;
  if (DISCRIMINATORS.has(token)) return 2;
  if (FLUFF.has(token)) return 0.25;
  // Many sellers leave the material out; a different material is caught separately (materialConflict).
  if (MATERIAL_PHRASES[token] !== undefined) return 0.35;
  if (isTypeWord(token)) return 1.5;
  if (isDescriptor(token)) return 0.7;
  return 2;
}
