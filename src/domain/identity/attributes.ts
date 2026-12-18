import type { CategoryId } from '../dictionaries/categories.ts';
import { GENDER_TERMS } from '../dictionaries/phrases.ts';
import { findPhrase } from '../text/normalize.ts';
import type { Attributes } from './types.ts';

const SIZE = '(?:xxs|xs|s|m|l|xl|xxl|xxxl|2xl|3xl|4xl)';

/** Counted features: "16 Vites", "28 Jant", "8 Telli", "6 Raflı", "12 Parça", "3 Kapaklı", "1200 Devir". */
const SPEC_NOUNS: Readonly<Record<string, string>> = {
  vites: 'vites', jant: 'jant', kadro: 'kadro', telli: 'tel', rafli: 'raf', raf: 'raf', parca: 'parca',
  kademeli: 'kademe', kademe: 'kademe', gozlu: 'goz', cekmeceli: 'cekmece', kapakli: 'kapak', kapili: 'kapi',
  katli: 'kat', bolmeli: 'bolme', hazneli: 'hazne', sepetli: 'sepet', devir: 'devir', programli: 'program',
  program: 'program', kisilik: 'kisilik', basamakli: 'basamak', tekerlekli: 'tekerlek', kapsul: 'kapsul',
};
const SPEC_PATTERN = new RegExp(
  `(?<![a-z0-9./])(\\d{1,4})\\s*'?\\s*(?:li|lu)?\\s+(${Object.keys(SPEC_NOUNS).join('|')})(?![a-z0-9])`,
  'g',
);
const BED_SIZE = /(?<![a-z0-9])(tek|cift)\s+kisilik(?![a-z0-9])/;
const SIZE_WORD: Readonly<Record<string, string>> = { small: 'S', medium: 'M', large: 'L', xlarge: 'XL', 'x-large': 'XL' };
const SIZE_WORD_PATTERN = /(?<![a-z0-9])(small|medium|large|xlarge|x-large)(?![a-z0-9])/;

/** Attribute text that is removed from model tokens once read. */
export const ATTRIBUTE_PATTERNS: readonly RegExp[] = [
  SPEC_PATTERN,
  /(?<![a-z0-9])(?:tek|cift)\s+kisilik(?![a-z0-9])/g,
  /(?<![a-z0-9])(?:small|medium|large|xlarge|x-large)(?![a-z0-9])/g,
  // "3'ü 1 arada", "2-in-1": a feature, not a model number.
  /(?<![a-z0-9])\d\s?'?\s?(?:u|si|i|ü)\s?1\s?arada(?![a-z0-9])/g,
  /(?<![a-z0-9])\d-in-1(?![a-z0-9])/g,
  /(?<![a-z0-9])\d+(?:\.\d+)?oz(?![a-z0-9])/g,
  /(?<![a-z0-9])700c(?![a-z0-9])/g,
  /(?<![\d.])(?:1\d{2}|2\d{2}|3\d{2})\/(?:6|8|10|12|16|24)(?![\d])/g,
  /(?<![a-z0-9.])(?:1[2-9]|2[0-4])k(?![a-z0-9])/g,
  /(?<![a-z0-9])kadro\s*(?:1[2-9]|2[0-4])(?:inc)?(?![a-z0-9])/g,
  /(?<![a-z0-9])\d+(?:\.\d+)?(?:gb|tb|mb)(?:\s+(?:ram|ssd|hdd|depolama|hafiza|dahili hafiza))?(?![a-z0-9])/g,
  /(?<![a-z0-9])\d+(?:\.\d+)?(?:inc|kg|g|lt|ml|w|hz|mah|cm|mm)(?![a-z0-9])/g,
  /(?<![a-z0-9])\d+(?:\.\d+)?x\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:cm|mm)?(?![a-z0-9])/g,
  /(?<![a-z0-9])20[12]\d(?![a-z0-9])/g,
  // TV screen in cm ("127 Ekran", "165 cm ekran") and percentages ("%100 pamuk").
  /(?<![a-z0-9.])\d{2,3}(?:cm)?\s+ekran(?![a-z0-9])/g,
  /%\s?\d{1,3}(?![0-9])/g,
  /(?<![a-z0-9.])\d{1,3}\s?%/g,
  /(?<![a-z0-9])\d+(?:\.\d+)?(?:ms|nits|mp|mah|hz)(?![a-z0-9])/g,
  // Durations: "48 Saat Nemlendirme", "6,5 Dk" (a feature, not a model number).
  /(?<![a-z0-9])\d{1,3}(?:\.\d)?\s?(?:saat|saatlik|dk|dakika|gun|gunluk)(?![a-z0-9])/g,
  // Pressure and suction: "3.2 Bar", "5000 Pa".
  /(?<![a-z0-9])\d+(?:\.\d+)?\s?(?:bar|pa|kpa)(?![a-z0-9])/g,
  new RegExp(`(?<![a-z0-9])${SIZE}\\s+beden(?![a-z0-9])`, 'g'),
  new RegExp(`(?<![a-z0-9])beden:?\\s*(?:${SIZE}|\\d{2})(?![a-z0-9])`, 'g'),
  /(?<![a-z0-9])\d{2}(?:\.5)?\s*numara(?![a-z0-9])/g,
  /(?<![a-z0-9])numara:?\s*\d{2}(?:\.5)?(?![a-z0-9])/g,
];

type MutableAttributes = { -readonly [K in keyof Attributes]: Attributes[K] };

export function extractAttributes(norm: string, category: CategoryId | null): Attributes {
  const a: MutableAttributes = {};

  const unlabeled: number[] = [];
  for (const m of norm.matchAll(/(?<![a-z0-9])(\d+(?:\.\d+)?)(gb|tb)(?:\s+(ram|ssd|hdd|depolama|hafiza|dahili))?(?![a-z0-9])/g)) {
    const gb = Number(m[1]) * (m[2] === 'tb' ? 1024 : 1);
    const label = m[3];
    if (label === 'ram') a.ramGb ??= gb;
    else if (label) a.storageGb ??= gb;
    else unlabeled.push(gb);
  }
  const values = [...new Set(unlabeled)].sort((x, y) => x - y);
  if (values.length >= 2) {
    const smallest = values[0]!;
    const largest = values[values.length - 1]!;
    a.storageGb ??= largest;
    if (smallest <= 64) a.ramGb ??= smallest;
  } else if (values.length === 1) {
    const v = values[0]!;
    const computer = category === 'laptop' || category === 'desktop';
    if (a.storageGb === undefined && (v >= 32 || !computer)) a.storageGb = v;
    else a.ramGb ??= v;
  }

  const inch = /(?<![a-z0-9])(\d{1,3}(?:\.\d{1,2})?)inc(?![a-z0-9])/.exec(norm);
  if (inch) {
    const v = Number(inch[1]);
    if (v >= 3 && v <= 120) a.screenInch = v;
  }

  const dims = /(?<![a-z0-9])(\d+(?:\.\d+)?x\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?)(cm|mm)?(?![a-z0-9])/.exec(norm);
  if (dims?.[1]) {
    a.dimensions = dims[1]
      .split('x')
      .map((v) => (dims[2] === 'mm' ? Number(v) / 10 : Number(v)))
      .sort((x, y) => x - y)
      .join('x');
  }

  // "1.000 ml", "1.000 gr", "1.000 lt" and "2.200 W" are thousands: nobody writes three decimals of them. A kilogram
  // keeps its decimals ("1.500 kg" is read 1.5), as both readings are written.
  const thousands = (n: string) => Number(/^[1-9]\d{0,2}\.\d{3}$/.test(n) ? n.replace('.', '') : n);
  const ml = /(?<![a-z0-9])(\d{1,4}(?:\.\d+)?)ml(?![a-z0-9])/.exec(norm);
  if (ml) a.volumeMl = thousands(ml[1]!);

  const kg = /(?<![a-z0-9])(\d{1,3}(?:\.\d+)?)kg(?![a-z0-9])/.exec(norm);
  if (kg) a.capacityKg = Number(kg[1]);
  // Two digits at least, so "5G" stays a network; not a rate ("40g/dk", "80 g/m²") nor one of "8G+256G".
  const g = /(?<![a-z0-9.+])(\d{1,3}\.\d{3}|\d{2,4})\s?(?:gr|g)(?![a-z0-9/+])/.exec(norm);
  if (g) a.weightG = thousands(g[1]!);
  const lt = /(?<![a-z0-9])(\d{1,4}(?:\.\d+)?)lt(?![a-z0-9])/.exec(norm);
  if (lt) a.capacityLt = thousands(lt[1]!);
  const watt = /(?<![a-z0-9])(\d{1,5}(?:\.\d+)?)w(?![a-z0-9])/.exec(norm);
  if (watt && thousands(watt[1]!) >= 5) a.powerW = thousands(watt[1]!);
  if (category === 'wearable') {
    const mm = /(?<![a-z0-9])(\d{2})mm(?![a-z0-9])/.exec(norm);
    if (mm && Number(mm[1]) >= 30 && Number(mm[1]) <= 55) a.caseMm = Number(mm[1]);
  }

  const size =
    new RegExp(`(?<![a-z0-9])(${SIZE})\\s+beden(?![a-z0-9])`).exec(norm)?.[1] ??
    new RegExp(`(?<![a-z0-9])beden:?\\s*(${SIZE}|\\d{2})(?![a-z0-9])`).exec(norm)?.[1] ??
    /(?<![a-z0-9])(\d{2}(?:\.5)?)\s*numara(?![a-z0-9])/.exec(norm)?.[1] ??
    // Not a pack count after a size ("4 Numara 46 Adet").
    /(?<![a-z0-9])numara:?\s*(\d{2}(?:\.5)?)(?![a-z0-9])(?!\s*(?:adet|pcs|li|lu|parca)(?![a-z]))/.exec(norm)?.[1];
  if (size) a.size = size;

  if (a.size === undefined) {
    const word = SIZE_WORD_PATTERN.exec(norm)?.[1];
    if (word) a.size = SIZE_WORD[word];
    // In bags and clothes "Mini" is a size ("Powershuttle Mini"); in phones it is a model (kept as a word).
    else if ((category === 'bag' || category === 'clothing' || category === 'home') && /(?<![a-z0-9])mini(?![a-z0-9])/.test(norm)) a.size = 'XS';
  }

  // A single length: pan or pot diameter, umbrella width, shelf length ("28 cm", "200cm").
  if (category !== 'tv' && category !== 'monitor' && category !== 'wearable') {
    const cm = /(?<![a-z0-9.x/])(\d{1,3}(?:\.\d)?)cm(?![a-z0-9])/.exec(norm);
    if (cm) a.lengthCm = Number(cm[1]);
  }

  const specs: Record<string, number> = {};
  for (const m of norm.matchAll(SPEC_PATTERN)) {
    const noun = SPEC_NOUNS[m[2]!]!;
    if (specs[noun] === undefined) specs[noun] = Number(m[1]);
  }
  // Umbrellas: "200/10" = 200 cm, 10 ribs.
  const umbrella = /(?<![\d.])(1\d{2}|2\d{2}|3\d{2})\/(6|8|10|12|16|24)(?![\d])/.exec(norm);
  if (umbrella && /semsiye/.test(norm)) {
    a.lengthCm ??= Number(umbrella[1]);
    specs['tel'] ??= Number(umbrella[2]);
  }
  // Bicycles: "700C" wheels (= 28"), frame "17K" / "Kadro 17".
  const wheel = /(?<![a-z0-9])700c(?![a-z0-9])/.exec(norm);
  if (wheel && specs['jant'] === undefined) specs['jant'] = 28;
  const frame = /(?<![a-z0-9.])(1[2-9]|2[0-4])k(?![a-z0-9])/.exec(norm) ?? /(?<![a-z0-9])kadro\s*(1[2-9]|2[0-4])(?:inc)?(?![a-z0-9])/.exec(norm);
  if (frame && /jant|vites|bisiklet|kadro/.test(norm)) specs['kadro'] ??= Number(frame[1]);
  const bed = BED_SIZE.exec(norm);
  if (bed) specs['kisilik'] = bed[1] === 'tek' ? 1 : 2;
  if (Object.keys(specs).length) a.specs = specs;
  if (/(?<![a-z0-9])(?:refill|yedek dolum|eko paket|ekonomik paket)(?![a-z0-9])/.test(norm)) a.refill = true;

  const gender = findPhrase(norm, GENDER_TERMS.map((g) => g.phrase));
  if (gender) a.gender = GENDER_TERMS.find((g) => g.phrase === gender.phrase)?.value;

  const year = /(?<![a-z0-9])(20[12]\d)(?![a-z0-9])/.exec(norm);
  if (year) a.year = Number(year[1]);

  return a;
}
