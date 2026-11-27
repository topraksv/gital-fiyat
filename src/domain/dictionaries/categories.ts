/**
 * Category groups. A group decides which differences matter (see matching/profiles.ts); a product
 * type (below) is the finer "what is it" used to tell an umbrella from a beach towel.
 */
export type CategoryId =
  | 'phone'
  | 'tablet'
  | 'laptop'
  | 'desktop'
  | 'monitor'
  | 'tv'
  | 'audio'
  | 'wearable'
  | 'console'
  | 'camera'
  | 'computer-parts'
  | 'large-appliance'
  | 'small-appliance'
  | 'kitchen'
  | 'furniture'
  | 'textile'
  | 'home'
  | 'outdoor'
  | 'sports'
  | 'clothing'
  | 'shoes'
  | 'bag'
  | 'jewelry'
  | 'beauty'
  | 'baby'
  | 'toy'
  | 'tool'
  | 'pet'
  | 'auto'
  | 'office'
  | 'accessory';

export interface ProductType {
  readonly id: string;
  /** Turkish label shown to the owner. */
  readonly label: string;
  readonly group: CategoryId;
  /** Folded phrases; matched with Turkish noun suffixes (şemsiyesi, yolluklar). */
  readonly terms: readonly string[];
}

const t = (id: string, label: string, group: CategoryId, terms: readonly string[]): ProductType => ({ id, label, group, terms });

/** Product types. Order does not matter: the type that appears first in a title wins. */
export const PRODUCT_TYPES: readonly ProductType[] = [
  t('smartphone', 'Akıllı telefon', 'phone', ['akilli telefon', 'cep telefonu', 'telefon', 'smartphone']),
  t('tablet', 'Tablet', 'tablet', ['tablet', 'galaxy tab']),
  t('laptop', 'Dizüstü bilgisayar', 'laptop', ['laptop', 'notebook', 'dizustu bilgisayar', 'dizustu', 'ultrabook']),
  t('desktop', 'Masaüstü bilgisayar', 'desktop', ['masaustu bilgisayar', 'all in one', 'mini pc', 'oyun bilgisayari']),
  t('monitor', 'Monitör', 'monitor', ['monitor', 'oyuncu monitoru']),
  t('tv', 'Televizyon', 'tv', ['televizyon', 'smart tv', 'led tv', 'qled tv', 'oled tv', 'tv']),
  t('headphones', 'Kulaklık', 'audio', ['kulaklik', 'kulak ici kulaklik', 'kulak ustu kulaklik', 'headphone', 'earbuds', 'galaxy buds']),
  t('speaker', 'Hoparlör', 'audio', ['hoparlor', 'bluetooth hoparlor', 'soundbar', 'ses sistemi']),
  t('smartwatch', 'Akıllı saat', 'wearable', ['akilli saat', 'smartwatch', 'apple watch', 'galaxy watch']),
  t('fitness-band', 'Akıllı bileklik', 'wearable', ['akilli bileklik']),
  t('console', 'Oyun konsolu', 'console', ['oyun konsolu', 'playstation 5', 'ps5', 'xbox series', 'nintendo switch']),
  t('camera', 'Kamera', 'camera', ['fotograf makinesi', 'aksiyon kamerasi', 'guvenlik kamerasi', 'web kamerasi', 'kamera']),
  t('storage-device', 'Depolama', 'computer-parts', ['harici disk', 'harici ssd', 'usb bellek', 'hafiza karti', 'ssd']),
  t('pc-part', 'Bilgisayar parçası', 'computer-parts', ['ekran karti', 'islemci', 'anakart', 'ram bellek']),
  t('mouse', 'Mouse', 'computer-parts', ['mouse', 'oyuncu mouse']),
  t('keyboard', 'Klavye', 'computer-parts', ['klavye', 'oyuncu klavyesi', 'mekanik klavye']),
  t('peripheral', 'Bilgisayar çevre birimi', 'computer-parts', ['mousepad', 'yazici', 'modem', 'router']),

  t('fridge', 'Buzdolabı', 'large-appliance', ['buzdolabi']),
  t('washer', 'Çamaşır makinesi', 'large-appliance', ['camasir makinesi']),
  t('dishwasher', 'Bulaşık makinesi', 'large-appliance', ['bulasik makinesi']),
  t('dryer', 'Kurutma makinesi', 'large-appliance', ['kurutma makinesi']),
  t('freezer', 'Derin dondurucu', 'large-appliance', ['derin dondurucu']),
  t('oven', 'Fırın', 'large-appliance', ['ankastre firin', 'firin']),
  t('hob', 'Ocak', 'large-appliance', ['set ustu ocak', 'ankastre ocak', 'ocak']),
  t('air-conditioner', 'Klima', 'large-appliance', ['klima']),
  t('boiler', 'Kombi', 'large-appliance', ['kombi']),
  t('hood', 'Davlumbaz', 'large-appliance', ['davlumbaz', 'aspirator']),

  t('vacuum', 'Süpürge', 'small-appliance', ['robot supurge', 'dikey supurge', 'supurge']),
  t('coffee-machine', 'Kahve makinesi', 'small-appliance', ['kahve makinesi', 'espresso makinesi', 'turk kahvesi makinesi']),
  t('tea-machine', 'Çay makinesi', 'small-appliance', ['cay makinesi']),
  t('blender', 'Blender', 'small-appliance', ['blender', 'el blender', 'blender seti']),
  t('mixer', 'Mikser', 'small-appliance', ['mikser']),
  t('airfryer', 'Fritöz', 'small-appliance', ['airfryer', 'air fryer', 'sicak hava fritozu', 'fritoz']),
  t('toaster', 'Tost makinesi', 'small-appliance', ['tost makinesi', 'ekmek kizartma makinesi']),
  t('iron', 'Ütü', 'small-appliance', ['buharli utu', 'utu']),
  t('steam-cleaner', 'Buharlı temizleyici', 'small-appliance', ['buharli temizleyici', 'buharli temizlik makinesi', 'buhar temizleyici', 'buharli temizlik cihazi', 'buharli mop']),
  t('shaver', 'Tıraş makinesi', 'small-appliance', ['tiras makinesi', 'sakal kesme makinesi', 'sakal sekillendirici', 'yuz sekillendirici', 'sac kesme makinesi', 'epilator']),
  t('hair-tool', 'Saç bakım cihazı', 'small-appliance', ['sac kurutma makinesi', 'fon makinesi', 'sac duzlestirici', 'sac masasi', 'sac sekillendirici']),
  t('shaver', 'Tıraş makinesi', 'small-appliance', ['tras makinesi', 'epilator']),
  t('kettle', 'Su ısıtıcı', 'small-appliance', ['kettle', 'su isitici']),
  t('food-processor', 'Mutfak robotu', 'small-appliance', ['mutfak robotu', 'mutfak sefi', 'mutfak makinesi', 'dograyici', 'rondo']),
  t('microwave', 'Mikrodalga', 'small-appliance', ['mikrodalga']),
  t('heater', 'Isıtıcı', 'small-appliance', ['isitici', 'vantilator', 'nem alma cihazi']),
  t('air-purifier', 'Hava temizleyici', 'small-appliance', ['hava temizleyici', 'hava temizleme cihazi', 'hava nemlendirici', 'nemlendirici cihaz']),

  t('pan', 'Tava', 'kitchen', ['krep tava', 'izgara tava', 'tava']),
  t('wok', 'Wok tava', 'kitchen', ['wok tava', 'wok']),
  t('pressure-cooker', 'Düdüklü tencere', 'kitchen', ['duduklu tencere']),
  t('pot', 'Tencere', 'kitchen', ['tencere']),
  t('cutlery', 'Çatal bıçak', 'kitchen', ['catal bicak takimi', 'bicak seti', 'bicak']),
  t('dinnerware', 'Yemek takımı', 'kitchen', ['yemek takimi', 'kahvalti takimi', 'tabak']),
  t('drinkware', 'Bardak', 'kitchen', ['fincan takimi', 'fincan', 'kupa', 'bardak']),
  t('cookware-set', 'Tencere seti', 'kitchen', ['tencere tava set', 'tencere set', 'tava set', 'pisirme set']),
  t('food-storage', 'Saklama kabı', 'kitchen', ['saklama kap', 'erzak kap', 'vakumlu kap', 'beslenme kutu']),
  t('dish-rack', 'Bulaşıklık', 'kitchen', ['bulasiklik', 'tabaklik']),
  t('cutting-board', 'Kesme tahtası', 'kitchen', ['kesme tahta']),
  t('bakeware', 'Fırın kabı', 'kitchen', ['borcam', 'kek kalib', 'firin tepsi', 'firin kab']),
  t('thermos', 'Termos', 'kitchen', ['termos bardak', 'termos kupa', 'termos', 'matara', 'mug']),
  t('teapot', 'Çaydanlık', 'kitchen', ['caydanlik']),

  t('bookcase', 'Kitaplık', 'furniture', ['kitaplik']),
  t('wardrobe', 'Gardırop', 'furniture', ['gardirop']),
  t('cabinet', 'Dolap', 'furniture', ['dolap']),
  t('desk', 'Çalışma masası', 'furniture', ['calisma masasi']),
  t('table', 'Masa', 'furniture', ['yemek masasi', 'masa']),
  t('coffee-table', 'Sehpa', 'furniture', ['sehpa']),
  t('chair', 'Sandalye', 'furniture', ['ofis koltugu', 'oyun koltugu', 'sandalye']),
  t('armchair', 'Koltuk', 'furniture', ['berjer', 'koltuk']),
  t('sofa', 'Kanepe', 'furniture', ['koltuk takimi', 'kanepe']),
  t('bed', 'Yatak', 'furniture', ['yatak', 'baza', 'karyola']),
  t('nightstand', 'Komodin', 'furniture', ['komodin']),
  t('shelf', 'Raf', 'furniture', ['duvar rafi', 'raf']),
  t('tv-unit', 'TV ünitesi', 'furniture', ['tv unitesi']),
  t('dresser', 'Şifonyer', 'furniture', ['sifonyer', 'dresuar']),
  t('display-cabinet', 'Vitrin', 'furniture', ['vitrin', 'vitrin dolab']),

  t('rug', 'Halı', 'textile', ['hali', 'kilim', 'yolluk']),
  t('doormat', 'Paspas', 'textile', ['kapi onu paspasi', 'banyo paspasi', 'paspas']),
  t('bedding', 'Nevresim', 'textile', ['nevresim takimi', 'nevresim', 'carsaf', 'yorgan', 'yastik', 'battaniye', 'pike']),
  t('curtain', 'Perde', 'textile', ['tul perde', 'stor perde', 'zebra perde', 'zebra stor', 'perde', 'jaluzi', 'guneslik', 'stor']),
  t('towel', 'Havlu', 'textile', ['plaj havlusu', 'havlu', 'bornoz']),
  t('cushion', 'Kırlent', 'textile', ['kirlent']),

  t('lamp', 'Aydınlatma', 'home', ['lambader', 'abajur', 'avize', 'aplik', 'lamba', 'led serit']),
  t('decor', 'Dekorasyon', 'home', ['vazo', 'cerceve', 'ayna', 'duvar saati', 'mum']),
  t('organizer', 'Düzenleyici', 'home', ['saklama kutu', 'organizer', 'duzenleyici', 'askilik', 'ayakkabilik']),
  t('trash-bin', 'Çöp kovası', 'home', ['cop kova', 'cop kutu', 'cop sepet']),
  t('cleaning-bucket', 'Temizlik kovası', 'home', ['temizlik kova', 'mop kova', 'paspas kova', 'su kova', 'temizlik set', 'mop set', 'temizlik araba', 'mop']),
  t('detergent-box', 'Deterjanlık', 'home', ['deterjanlik', 'deterjan kova', 'deterjan saklama kova', 'deterjan saklama kap', 'deterjan saklama kutu', 'deterjan kutu', 'deterjan kap']),
  t('detergent', 'Deterjan', 'home', ['camasir deterjan', 'bulasik deterjan', 'bulasik makinesi tablet', 'sivi deterjan', 'toz deterjan', 'deterjan', 'yumusatici']),
  t('toilet-brush', 'Klozet fırçası', 'home', ['klozet firca', 'tuvalet firca', 'wc firca']),
  t('bath-set', 'Banyo seti', 'home', ['banyo set', 'banyo takim']),
  t('laundry-basket', 'Çamaşır sepeti', 'home', ['camasir sepet', 'kirli sepet', 'kirli camasir sepet']),
  t('drying-rack', 'Çamaşır kurutmalık', 'home', ['camasir kurutmalik', 'kurutmalik']),
  t('bucket', 'Kova', 'home', ['kova']),

  t('umbrella', 'Şemsiye', 'outdoor', ['plaj semsiyesi', 'bahce semsiyesi', 'semsiye']),
  t('tent', 'Çadır', 'outdoor', ['kamp cadiri', 'cadir']),
  t('sleeping-bag', 'Uyku tulumu', 'outdoor', ['uyku tulumu']),
  t('camp-chair', 'Kamp sandalyesi', 'outdoor', ['kamp sandalyesi', 'katlanir sandalye', 'plaj sandalyesi']),
  t('lounger', 'Şezlong', 'outdoor', ['plaj sezlongu', 'sezlong']),
  t('grill', 'Mangal', 'outdoor', ['mangal', 'barbeku']),
  t('garden-tool', 'Bahçe aleti', 'outdoor', ['bahce hortumu', 'cim bicme makinesi']),

  t('bicycle', 'Bisiklet', 'sports', ['elektrikli bisiklet', 'bisiklet', 'mtb']),
  t('scooter', 'Scooter', 'sports', ['elektrikli scooter', 'scooter']),
  t('fitness', 'Fitness ekipmanı', 'sports', ['kosu bandi', 'kondisyon bisikleti', 'dambil', 'agirlik seti', 'yoga mati', 'pilates topu']),
  t('ball', 'Top', 'sports', ['futbol topu', 'basketbol topu', 'voleybol topu']),

  t('shoes', 'Ayakkabı', 'shoes', ['spor ayakkabi', 'kosu ayakkabisi', 'topuklu ayakkabi', 'ayakkabi', 'sneaker', 'krampon']),
  t('boots', 'Bot', 'shoes', ['bot', 'cizme']),
  t('slippers', 'Terlik', 'shoes', ['terlik', 'sandalet', 'babet', 'loafer', 'patik']),
  t('top', 'Üst giyim', 'clothing', ['tisort', 't-shirt', 'tshirt', 't shirt', 'gomlek', 'bluz', 'sweatshirt', 'hoodie', 'kazak', 'hirka', 'atlet', 'polo yaka']),
  t('bottom', 'Alt giyim', 'clothing', ['kot pantolon', 'pantolon', 'jean', 'etek', 'sort', 'tayt', 'esofman alti']),
  t('outerwear', 'Dış giyim', 'clothing', ['mont', 'kaban', 'ceket', 'yelek', 'yagmurluk', 'trenckot', 'blazer']),
  t('dress', 'Elbise', 'clothing', ['elbise', 'takim elbise', 'tulum']),
  t('homewear', 'Ev giyim', 'clothing', ['pijama takimi', 'pijama', 'gecelik', 'esofman takimi', 'esofman']),
  t('underwear', 'İç giyim', 'clothing', ['ic camasiri', 'boxer', 'sutyen', 'corap', 'mayo', 'bikini']),
  t('headwear', 'Şapka', 'clothing', ['sapka', 'bere', 'atki', 'eldiven']),
  t('bag', 'Çanta', 'bag', ['sirt cantasi', 'el cantasi', 'laptop cantasi', 'bel cantasi', 'omuz cantasi', 'canta', 'valiz', 'cuzdan']),
  t('watch', 'Kol saati', 'jewelry', ['kol saati', 'saat']),
  t('sunglasses', 'Gözlük', 'jewelry', ['gunes gozlugu', 'gozluk']),
  t('jewelry', 'Takı', 'jewelry', ['kolye', 'bileklik', 'yuzuk', 'kupe']),

  t('perfume', 'Parfüm', 'beauty', ['parfum', 'edp', 'edt', 'deodorant']),
  t('skincare', 'Cilt bakımı', 'beauty', ['nemlendirici', 'krem', 'serum', 'tonik', 'temizleme jeli', 'yuz maskesi']),
  t('makeup', 'Makyaj', 'beauty', ['ruj', 'fondoten', 'maskara', 'kapatici', 'far paleti', 'oje']),
  t('haircare', 'Saç bakımı', 'beauty', ['sampuan', 'sac kremi', 'sac maskesi']),
  t('oral-care', 'Ağız bakımı', 'beauty', ['elektrikli dis fircasi', 'dis fircasi', 'dis macunu']),
  t('stroller', 'Bebek arabası', 'baby', ['bebek arabasi', 'puset']),
  t('baby-gear', 'Bebek ürünü', 'baby', ['oto koltugu', 'mama sandalyesi', 'bebek bezi', 'biberon', 'emzik', 'park yatak', 'bebek yatagi']),
  t('toy', 'Oyuncak', 'toy', ['oyuncak', 'lego', 'yapboz', 'puzzle', 'pelus', 'kutu oyunu', 'oyun seti']),
  t('power-tool', 'Elektrikli alet', 'tool', ['sarjli vidalama', 'vidalama', 'matkap', 'spiral', 'zimpara', 'testere']),
  t('hand-tool', 'El aleti', 'tool', ['takim cantasi', 'tornavida', 'pense', 'merdiven']),
  t('pet-food', 'Mama', 'pet', ['kedi mamasi', 'kopek mamasi', 'mama']),
  t('pet-supply', 'Evcil hayvan ürünü', 'pet', ['kedi kumu', 'kedi tirmalama', 'tasma']),
  t('tyre', 'Lastik', 'auto', ['oto lastik', 'lastik']),
  t('car-electronics', 'Araç elektroniği', 'auto', ['arac kamerasi', 'oto teyp']),
  t('motor-oil', 'Motor yağı', 'auto', ['motor yagi']),
  t('stationery', 'Kırtasiye', 'office', ['defter', 'kalem', 'ajanda']),
  // A guide about a product names the product: "Canon EOS R50 User Guide", "… For Dummies".
  t('book', 'Kitap', 'office', ['kitap', 'kitabi', 'user guide', 'handbook', 'for dummies', 'pocket guide', 'kullanim kilavuzu', 'rehberi']),

  // Accessories: the listing is an add-on for another product.
  t('case', 'Kılıf', 'accessory', ['telefon kilifi', 'kilif', 'kapak']),
  t('screen-protector', 'Ekran koruyucu', 'accessory', ['ekran koruyucu', 'kamera koruyucu', 'lens koruyucu', 'kamera lens koruma', 'kamera lensi', 'temperli cam', 'koruma cami', 'hayalet cam', 'koruyucu film', 'cam ekran']),
  t('charger', 'Şarj aleti', 'accessory', ['sarj aleti', 'sarj cihazi', 'sarj kablosu', 'sarj adaptoru', 'guc adaptoru', 'sarj kutusu', 'powerbank', 'kablo']),
  t('strap', 'Kordon', 'accessory', ['kordon', 'kayis']),
  t('holder', 'Tutucu', 'accessory', ['telefon tutucu', 'telefon standi', 'tutucu']),
  t('spare-part', 'Yedek parça', 'accessory', ['yedek parca', 'aksesuar', 'aksesuar seti', 'bagcik', 'tabanlik', 'temizleme kiti', 'semsiye kazigi', 'semsiye kilifi', 'izgara teli']),
];

/** Single nouns that, right after a product type, turn the listing into its accessory ("telefon tutucu"). */
export const ACCESSORY_NOUNS: readonly string[] = [
  'kilif', 'kilifi', 'kapak', 'kapagi', 'tutucu', 'tutucusu', 'standi', 'kordon', 'kordonu', 'kayis', 'kayisi',
  'bagcik', 'bagcigi', 'kazik', 'kazigi', 'koruyucu', 'koruyucusu', 'askisi', 'tabanligi', 'yedek', 'filtresi',
  'aparat', 'aparati', 'bidon', 'bidonu', 'ayagi', 'agirligi', 'baslik', 'basligi', 'adaptoru', 'kablosu',
  'aksesuar', 'aksesuari', 'aksesuarlari',
];

/** "X ile uyumlu", "X için": the listing is made for another product. */
export const COMPATIBILITY_MARKERS: readonly string[] = ['uyumlu', 'icin'];

/** Product lines that imply a type when no type word is written. */
export const SERIES_TYPE: Readonly<Record<string, string>> = {
  iphone: 'smartphone',
  galaxy: 'smartphone',
  redmi: 'smartphone',
  poco: 'smartphone',
  pixel: 'smartphone',
  ipad: 'tablet',
  matepad: 'tablet',
  macbook: 'laptop',
  matebook: 'laptop',
  thinkpad: 'laptop',
  ideapad: 'laptop',
  zenbook: 'laptop',
  vivobook: 'laptop',
  imac: 'desktop',
  'mac mini': 'desktop',
  airpods: 'headphones',
  playstation: 'console',
  xbox: 'console',
  'air force': 'shoes',
  'air max': 'shoes',
  'air jordan': 'shoes',
  'dunk low': 'shoes',
  'stan smith': 'shoes',
  superstar: 'shoes',
  samba: 'shoes',
  gazelle: 'shoes',
  'chuck taylor': 'shoes',
  billy: 'bookcase',
  kallax: 'shelf',
  poang: 'armchair',
  ektorp: 'sofa',
};

export const TYPE_BY_ID: ReadonlyMap<string, ProductType> = new Map(PRODUCT_TYPES.map((p) => [p.id, p]));

/**
 * Terms that also appear in other products' titles as a feature ("1 TB SSD" in a laptop, "10 saat pil"
 * in headphones, "12 MP kamera" in a phone). They name the product only when no other type is written.
 */
export const WEAK_TYPE_TERMS: ReadonlySet<string> = new Set([
  'ssd', 'kablo', 'kapak', 'saat', 'kamera', 'deterjan', 'tv', 'kova', 'mop', 'bot', 'islemci', 'paspas', 'klavye', 'mouse',
  'organizer', 'duzenleyici',
]);

/** Every word of every type term ("cop", "kova", "akilli", "telefon"), for weighting title words. */
export const TYPE_WORDS: ReadonlySet<string> = new Set(PRODUCT_TYPES.flatMap((p) => p.terms.flatMap((term) => term.split(' '))));

/** The last word of every type term ("saat" of "akilli saat"): a word that can end a noun phrase as its head. */
export const TYPE_HEAD_WORDS: ReadonlySet<string> = new Set(PRODUCT_TYPES.flatMap((p) => p.terms.map((term) => term.split(' ').pop() ?? '')));

/** Every type and accessory term, for removing them from model words. */
export const ALL_TYPE_TERMS: readonly string[] = PRODUCT_TYPES.flatMap((p) => p.terms);

/**
 * Phone chip names in marketing text ("A20 Pro Çip"). Tied to the model, so they add nothing for
 * phones; for computers the chip (M4) is part of the model and is kept.
 */
export const PHONE_CHIP_PATTERN = /(?<![a-z0-9])a\d{1,2}(?:\s+(?:pro|bionic))?\s+(?:cip|chip)(?![a-z0-9])/g;
