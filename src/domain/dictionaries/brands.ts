/**
 * Known brands, folded (lower case, no diacritics).
 * `series` are product lines that imply the brand when the brand itself is missing ("iPhone" → Apple).
 * `ambiguous` brands are also common words or colors ("mavi" = blue) and only count at the start of a title.
 */
export interface BrandEntry {
  readonly name: string;
  readonly display: string;
  readonly aliases?: readonly string[];
  readonly series?: readonly string[];
  readonly ambiguous?: boolean;
}

export const BRANDS: readonly BrandEntry[] = [
  // Phones, computers, electronics
  { name: 'apple', display: 'Apple', series: ['iphone', 'ipad', 'macbook', 'imac', 'mac mini', 'airpods', 'apple watch'] },
  { name: 'samsung', display: 'Samsung', series: ['galaxy'] },
  { name: 'lego', display: 'LEGO' },
  // Pampers is sold as "Prima" in Turkey.
  { name: 'pampers', display: 'Pampers', aliases: ['prima'] },
  { name: 'xiaomi', display: 'Xiaomi', series: ['redmi', 'poco'] },
  { name: 'huawei', display: 'Huawei', series: ['matepad', 'matebook'] },
  { name: 'honor', display: 'Honor' },
  { name: 'oppo', display: 'Oppo' },
  { name: 'vivo', display: 'vivo' },
  { name: 'realme', display: 'realme' },
  { name: 'oneplus', display: 'OnePlus' },
  { name: 'google', display: 'Google', series: ['pixel'] },
  { name: 'nokia', display: 'Nokia' },
  { name: 'tecno', display: 'Tecno' },
  { name: 'infinix', display: 'Infinix' },
  { name: 'casper', display: 'Casper' },
  { name: 'general mobile', display: 'General Mobile' },
  { name: 'reeder', display: 'Reeder' },
  { name: 'lenovo', display: 'Lenovo', series: ['thinkpad', 'ideapad', 'legion', 'thinkbook'] },
  { name: 'hp', display: 'HP', series: ['victus', 'omen', 'pavilion', 'elitebook', 'probook'] },
  { name: 'dell', display: 'Dell', series: ['alienware', 'inspiron', 'latitude', 'vostro'] },
  { name: 'asus', display: 'ASUS', series: ['zenbook', 'vivobook', 'rog strix', 'tuf gaming'] },
  { name: 'acer', display: 'Acer', series: ['nitro', 'predator', 'aspire'] },
  { name: 'msi', display: 'MSI' },
  { name: 'monster', display: 'Monster', series: ['abra', 'tulpar'] },
  { name: 'microsoft', display: 'Microsoft', series: ['surface', 'xbox'] },
  { name: 'sony', display: 'Sony', series: ['playstation'] },
  { name: 'nintendo', display: 'Nintendo' },
  { name: 'lg', display: 'LG' },
  { name: 'philips', display: 'Philips' },
  { name: 'tcl', display: 'TCL' },
  { name: 'toshiba', display: 'Toshiba' },
  { name: 'vestel', display: 'Vestel' },
  { name: 'grundig', display: 'Grundig' },
  { name: 'jbl', display: 'JBL' },
  { name: 'anker', display: 'Anker' },
  { name: 'logitech', display: 'Logitech' },
  { name: 'razer', display: 'Razer' },
  { name: 'steelseries', display: 'SteelSeries' },
  { name: 'hyperx', display: 'HyperX' },
  { name: 'corsair', display: 'Corsair' },
  { name: 'garmin', display: 'Garmin' },
  { name: 'amazfit', display: 'Amazfit' },
  // Home appliances
  { name: 'arcelik', display: 'Arçelik' },
  { name: 'beko', display: 'Beko' },
  { name: 'bosch', display: 'Bosch' },
  { name: 'siemens', display: 'Siemens' },
  { name: 'profilo', display: 'Profilo' },
  { name: 'altus', display: 'Altus' },
  { name: 'regal', display: 'Regal' },
  { name: 'tefal', display: 'Tefal' },
  { name: 'karaca', display: 'Karaca' },
  { name: 'korkmaz', display: 'Korkmaz', ambiguous: true },
  { name: 'arzum', display: 'Arzum' },
  { name: 'fakir', display: 'Fakir' },
  { name: 'dyson', display: 'Dyson' },
  { name: 'roborock', display: 'Roborock' },
  { name: 'braun', display: 'Braun' },
  { name: 'sinbo', display: 'Sinbo' },
  { name: 'kiwi', display: 'Kiwi', ambiguous: true },
  { name: 'delonghi', display: "De'Longhi", aliases: ['de longhi', "de'longhi"] },
  { name: 'nespresso', display: 'Nespresso' },
  { name: 'king', display: 'King', ambiguous: true },
  { name: 'ikea', display: 'IKEA', series: ['billy', 'hemnes', 'kallax', 'malm', 'poang', 'ektorp', 'kivik', 'brimnes', 'micke', 'linnmon', 'besta', 'ivar', 'alex'] },
  // Clothing and shoes
  { name: 'nike', display: 'Nike', series: ['air force', 'air max', 'air jordan', 'dunk low'] },
  { name: 'adidas', display: 'adidas', series: ['stan smith', 'superstar', 'samba', 'gazelle', 'ultraboost'] },
  { name: 'puma', display: 'Puma' },
  { name: 'new balance', display: 'New Balance' },
  { name: 'reebok', display: 'Reebok' },
  { name: 'converse', display: 'Converse', series: ['chuck taylor'] },
  { name: 'vans', display: 'Vans' },
  { name: 'skechers', display: 'Skechers' },
  { name: 'under armour', display: 'Under Armour' },
  { name: 'the north face', display: 'The North Face' },
  { name: 'columbia', display: 'Columbia' },
  { name: 'lacoste', display: 'Lacoste' },
  { name: 'tommy hilfiger', display: 'Tommy Hilfiger' },
  { name: 'calvin klein', display: 'Calvin Klein' },
  { name: 'levis', display: "Levi's", aliases: ["levi's"] },
  { name: 'mavi', display: 'Mavi', ambiguous: true },
  { name: 'koton', display: 'Koton' },
  { name: 'lc waikiki', display: 'LC Waikiki', aliases: ['lcw'] },
  { name: 'defacto', display: 'DeFacto' },
  { name: 'zara', display: 'Zara' },
  { name: 'mango', display: 'Mango', ambiguous: true },
  { name: 'h&m', display: 'H&M' },
  { name: 'pull&bear', display: 'Pull&Bear' },
  { name: 'bershka', display: 'Bershka' },
  { name: 'massimo dutti', display: 'Massimo Dutti' },
  { name: 'us polo assn', display: 'U.S. Polo Assn.', aliases: ['u.s. polo assn', 'us polo', 'u.s. polo'] },
  { name: 'kinetix', display: 'Kinetix' },
  { name: 'lumberjack', display: 'Lumberjack' },
  { name: 'hummel', display: 'Hummel' },
  { name: 'jack & jones', display: 'Jack & Jones', aliases: ['jack&jones', 'jack jones'] },
];

export interface BrandLookup {
  readonly entry: BrandEntry;
  readonly phrase: string;
}

/** Every brand name and alias, mapped to its entry. */
export const BRAND_PHRASES: ReadonlyMap<string, BrandEntry> = new Map(
  BRANDS.flatMap((b) => [[b.name, b] as const, ...(b.aliases ?? []).map((a) => [a, b] as const)]),
);

/** Every series phrase, mapped to its brand. */
export const SERIES_PHRASES: ReadonlyMap<string, BrandEntry> = new Map(
  BRANDS.flatMap((b) => (b.series ?? []).map((s) => [s, b] as const)),
);
