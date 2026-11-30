import type { Condition, Warranty } from '../identity/types.ts';

/** Phrases removed before model tokens are compared. */
export const NOISE_PHRASES: readonly string[] = [
  'sponsorlu reklam', 'ucretsiz kargo', 'hizli kargo', 'ayni gun kargo', 'yarin kargoda', 'son model',
  'yeni sezon', 'beyaz esya', 'en ucuz', 'resmi distributor', 'distributor garantili',
  // Feature phrases whose words (Ultra, Mini, Pro, Plus) would otherwise read as model names.
  '4k ultra hd', 'ultra hd', 'full hd', 'qd mini led', 'mini led', 'hdr10 plus', 'hdr 10 plus', 'dolby vision',
  'dolby atmos', 'ultra ince', 'ultra hafif', 'ultra genis', 'ultra retina', 'super retina', 'liquid retina',
  'retina ekran', 'yapay zeka', 'google tv', 'android tv', 'uydu alicili', 'pro ses', 'ekstra bas', 'multi system',
  'type c', 'usb c', 'usb type c', 'aktif gurultu engelleme', 'gurultu engelleme', 'surround ses', 'max ses',
  'su gecirmez', 'su gecirmeyen', 'su itici', 'omur boyu garanti', 'omur boyu', 'md fren', 'hd fren', 'v fren',
  'disk fren', 'hidrolik disk fren', 'mekanik disk fren', 'h disk fren', 'hizli sarj', 'super hizli sarj',
  'erkeklere ozel', 'kadinlara ozel', 'cocuklara ozel', 'unisex',
];

/** Translations and spellings that mean the same ("Sterilised" = "Kısırlaştırılmış"). */
export const TOKEN_SYNONYMS: Readonly<Record<string, string>> = {
  sterilised: 'kisirlastirilmis', sterilized: 'kisirlastirilmis', sterilize: 'kisirlastirilmis', kisir: 'kisirlastirilmis',
  adult: 'yetiskin', kitten: 'yavru', puppy: 'yavru', junior: 'yavru', shampoo: 'sampuan', organizer: 'duzenleyici',
  backpack: 'canta', bag: 'canta', jacket: 'mont', mug: 'kupa', bottle: 'sise', classic: 'klasik',
  headset: 'kulaklik', headphones: 'kulaklik', speaker: 'hoparlor', inox: 'paslanmaz', stainless: 'paslanmaz',
  dbl: 'double', jkt: 'mont', poly: 'polyester', tee: 'tisort', mentol: 'menthol', steel: 'celik',
};

/** Technical tokens by shape: water rating, resolution, interface generations, surround channels. */
export const NOISE_PATTERNS: readonly RegExp[] = [
  /^ipx?\d{1,2}$/, /^\d{3,4}p$/, /^[2458]k$/, /^hdr\d*$/, /^wifi\d$/, /^g?ddr\d$/, /^lpddr\d+x?$/, /^usb\d$/,
  /^bt\d$/, /^pcie\d$/, /^[57]\.1$/, /^w1[01]h?$/, /^win1[01]$/, /^gen\d$/, /^\d+(?:\.\d+)?(?:ms|hz|nits|mp|mah|w|v)$/,
];

/** Single tokens ignored when model tokens are compared. */
export const STOPWORDS: ReadonlySet<string> = new Set([
  've', 'ile', 'icin', 'the', 'and', 'for', 'with', 'of', 'yeni', 'new', 'model', 'modeli', 'urun', 'urunu',
  'orijinal', 'orjinal', 'original', 'fiyati', 'fiyat', 'kampanya', 'kampanyali', 'firsat', 'indirim',
  'indirimli', 'hediye', 'hediyeli', 'kutulu', 'faturali', 'garantili', 'garanti', 'turkiye', 'tr',
  'distributor', 'resmi', 'sponsorlu', 'reklam', 'renk', 'rengi', 'beden', 'numara', 'adet', 'cm', 'mm',
  'ozellikli', 'destekli', 'premium', 'da', 'de', 'ki', 'bir', 'me', 'or', 'veya', 'olan', 'en', 'tl', 'seri',
  'serisi', 'series', 'eu', 'bt', 'tm', 'rtm', 'udh', 'qd', 'miniled', 'dimming',
]);

/** Feature tokens that say nothing about which model a product is. */
export const NOISE_TOKENS: ReadonlySet<string> = new Set([
  '4g', '5g', 'lte', 'nfc', 'wifi', 'wi', 'fi', 'bluetooth', 'usb', 'type', 'dual', 'sim', 'esim', 'android',
  'ios', 'smart', 'akilli', 'dijital', 'digital', 'kablosuz', 'wireless', 'hd', 'fhd', 'uhd', '4k', '8k',
  'ram', 'ssd', 'hdd', 'depolama', 'hafiza', 'ekran', 'inc', 'gb', 'tb', 'rgb', 'dts', 'cpu', 'gpu', 'cekirdek',
  'cekirdekli', 'bellek', 'windows', 'freedos', 'macos', 'google', 'uydu', 'alicili', 'cellular', 'gps', 'hdr',
  'dolby', 'atmos', 'qhd', 'wqhd', 'uwqhd', 'ips', 'va', 'tn', 'mprt', 'gtg', 'vesa', 'freesync', 'gsync', 'hdmi',
  'displayport', 'dp', 'kablolu', 'mikrofonlu', 'inch', 'inc', 'cm', 'nesil', 'surum', 'versiyon', 'version',
]);

/**
 * Words that separate otherwise similar models ("17 Pro" vs "17 Pro Max").
 * Two listings with a different set of these words are different products.
 */
export const DISCRIMINATORS: ReadonlySet<string> = new Set([
  'pro', 'max', 'plus', 'ultra', 'mini', 'lite', 'fe', 'air', 'se', 'neo', 'note', 'edge', 'fold', 'flip',
  'slim', 'xl', 'mid', 'low', 'high', 'go', 'turbo', 'gt', 'deluxe',
]);

export const WARRANTY_RULES: readonly { readonly value: Exclude<Warranty, 'unknown'>; readonly pattern: RegExp }[] = [
  { value: 'importer', pattern: /ithalatci/ },
  { value: 'none', pattern: /garantisiz/ },
  { value: 'foreign', pattern: /yurt ?disi (?:versiyon|garantili)|global versiyon/ },
  {
    value: 'official',
    pattern: /(?:apple|samsung|xiaomi|turkiye|tr) garantili|turkiye garanti|resmi distributor|distributor garantili|resmi garantili/,
  },
];

/** Phrases removed once warranty has been read. */
export const WARRANTY_PHRASES: readonly string[] = [
  'apple turkiye garantili', 'samsung turkiye garantili', 'xiaomi turkiye garantili', 'turkiye garantili',
  'ithalatci garantili', 'ithalatci firma garantili', 'resmi distributor garantili', 'distributor garantili',
  'apple tr garantili', 'tr garantili', 'yurt disi versiyon', 'global versiyon', 'garantisiz', 'ithalatci',
];

export const CONDITION_RULES: readonly { readonly value: Exclude<Condition, 'new'>; readonly pattern: RegExp }[] = [
  { value: 'used', pattern: /ikinci el|2\. ?el(?![a-z])|kullanilmis/ },
  { value: 'refurbished', pattern: /yenilenmis|yenilenen|refurbished/ },
  { value: 'display', pattern: /teshir|outlet|kutusu (?:acik|hasarli)|kutu hasarli|hasarli kutu/ },
];

export const CONDITION_PHRASES: readonly string[] = [
  'ikinci el', 'kullanilmis', 'yenilenmis urun', 'yenilenmis', 'yenilenen', 'refurbished', 'teshir urunu',
  'teshir', 'outlet', 'kutusu acik', 'kutusu hasarli', 'kutu hasarli', 'hasarli kutu',
];

export const GENDER_TERMS: readonly { readonly value: string; readonly phrase: string }[] = [
  { value: 'boy', phrase: 'erkek cocuk' },
  { value: 'girl', phrase: 'kiz cocuk' },
  { value: 'men', phrase: 'erkek' },
  { value: 'women', phrase: 'kadin' },
  { value: 'unisex', phrase: 'unisex' },
  { value: 'kids', phrase: 'cocuk' },
  { value: 'baby', phrase: 'bebek' },
  // A pet's age: kitten and puppy food is not the adult one.
  { value: 'kids', phrase: 'yavru' },
  { value: 'kids', phrase: 'kitten' },
  { value: 'kids', phrase: 'puppy' },
  { value: 'kids', phrase: 'junior' },
];
