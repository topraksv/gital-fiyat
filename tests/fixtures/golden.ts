import type { Band, ListingInput } from '../../src/domain/index.ts';

/**
 * Golden set: labelled pairs. Expected bands are the owner-facing truth; percentages may move when the
 * algorithm is tuned, bands may not. "synthetic" titles imitate marketplace listings until real ones
 * are captured from the owner's browser.
 */
export interface GoldenCase {
  readonly name: string;
  readonly candidate: ListingInput;
  readonly band: Band;
  readonly sameProduct: boolean;
}

export interface GoldenGroup {
  readonly reference: ListingInput;
  readonly cases: readonly GoldenCase[];
}

const t = (title: string, extra: Partial<ListingInput> = {}): ListingInput => ({ title, ...extra });

export const GOLDEN: readonly GoldenGroup[] = [
  {
    // Akakçe product page "iPhone 17 Pro Max 256 GB", seller rows; MediaMarkt and Amazon searches (2026-11-23).
    reference: t('Apple iPhone 17 Pro Max 256 GB Kozmik Turuncu (Apple Türkiye Garantili)', { price: 111499 }),
    cases: [
      { name: 'idefix, same', candidate: t('Apple iPhone 17 Pro Max 256 Gb Kozmik Turuncu (Apple Türkiye Garantili)', { price: 113849 }), band: 'same', sameProduct: true },
      { name: 'Avansas, same', candidate: t('Apple iPhone 17 Pro Max 256GB Kozmik Turuncu - Apple Türkiye Garantili', { price: 113599 }), band: 'same', sameProduct: true },
      { name: 'n11, short color name', candidate: t('Apple iPhone 17 Pro Max 256 GB (Apple Türkiye Garantili) turuncu', { price: 111499 }), band: 'same', sameProduct: true },
      { name: 'A101, warranty not stated', candidate: t('Apple iPhone 17 Pro Max 256 GB Cep Telefonu Kozmik Turuncu', { price: 111499 }), band: 'same', sameProduct: true },
      { name: 'Pazarama, no brand word', candidate: t('iPhone 17 Pro Max 256 GB Kozmik Turuncu', { price: 106999 }), band: 'same', sameProduct: true },
      { name: 'Amazon, color after marketing tail', candidate: t("Apple iPhone 17 Pro Max 256 GB:ProMotion teknolojisine sahip 6.9 inç ekran, A19 Pro Çip, Bir iPhone'da Şimdiye Kadarki En İyi Pil Ömrü;Kozmik Turuncu", { price: 111499 }), band: 'same', sameProduct: true },
      { name: 'MediaMarkt with part number', candidate: t('APPLE iPhone 17 Pro Max 256 GB Akıllı Telefon Kozmik Turuncu MFYN4TU/A', { price: 111499 }), band: 'same', sameProduct: true },
      { name: 'Trendyol, importer warranty', candidate: t('Apple iPhone 17 Pro Max 256GB Kozmik Turuncu (İthalatçı Garantili)', { price: 105999 }), band: 'near', sameProduct: true },
      { name: 'PttAVM, importer warranty, dotted İ', candidate: t('Apple İphone 17 Pro Max 256 Gb Kozmik Turuncu (İthalatçı Garantili)', { price: 106999 }), band: 'near', sameProduct: true },
      { name: 'Trendyol, other color and importer', candidate: t('Apple iPhone 17 Pro Max 256GB Abis (İthalatçı Garantili)', { price: 105999 }), band: 'near', sameProduct: true },
      { name: 'PttAVM, silver and importer', candidate: t('Apple İphone 17 Pro Max 256 Gb Gümüş (İthalatçı Garantili)', { price: 113000 }), band: 'near', sameProduct: true },
      { name: 'MediaMarkt, other color', candidate: t('APPLE iPhone 17 Pro Max 256 GB Akıllı Telefon Derin Mavi MFYP4TU/A', { price: 111499 }), band: 'near', sameProduct: true },
      { name: 'MediaMarkt, RAM written, other color', candidate: t('APPLE iPhone 17 Pro Max 12 GB 256 GB Akıllı Telefon Gümüş', { price: 113000 }), band: 'near', sameProduct: true },
      { name: 'Amazon, 512 GB', candidate: t('Apple iPhone 17 Pro Max 512 GB:ProMotion teknolojisine sahip 6.9 inç ekran, A19 Pro Çip', { price: 119999 }), band: 'near', sameProduct: true },
      { name: 'Amazon, next generation', candidate: t('Apple iPhone 18 Pro Max, 256 GB, A20 Pro Çip', { price: 139999 }), band: 'weak', sameProduct: false },
      { name: 'MediaMarkt, next generation', candidate: t('APPLE MJXR4TU/A iPhone 18 Pro Max 256 GB Akıllı Telefon Buz Mavisi', { price: 139999 }), band: 'weak', sameProduct: false },
      { name: 'Akakçe, Pro instead of Pro Max', candidate: t('iPhone 17 Pro 256 GB Kozmik Turuncu', { price: 98499 }), band: 'weak', sameProduct: false },
      { name: 'Amazon, iPhone Air', candidate: t('Sponsorlu Reklam - Apple iPhone Air 1 TB - Pamuk Beyazı', { price: 104999 }), band: 'weak', sameProduct: false },
      { name: 'Amazon, iPhone 17e at half price', candidate: t('Apple iPhone 17e 256 GB: 6.1 inç Super Retina XDR Ekran, A19 Çip', { price: 49999 }), band: 'weak', sameProduct: false },
      { name: 'Amazon, Apple case', candidate: t('Apple iPhone 17 Pro için MagSafe özellikli Silikon Kılıf - Gece Yarısı', { price: 2499 }), band: 'unrelated', sameProduct: false },
      { name: 'Amazon, third-party case same color', candidate: t('Torras Apple iPhone 17 Pro ile Uyumlu SlimFit MagSafe Kılıf, Turuncu', { price: 899 }), band: 'unrelated', sameProduct: false },
      { name: 'Amazon, lens protector', candidate: t('Babilden iPhone 17 Pro / 17 Pro Max İle Uyumlu Safir Lens Koruyucu Ultra Dayanıklı', { price: 399 }), band: 'unrelated', sameProduct: false },
      { name: 'Amazon, budget phone of another brand', candidate: t('Xiaomi REDMI Note 17 Pro 5G 256GB 8GB RAM, Siyah', { price: 14999 }), band: 'unrelated', sameProduct: false },
    ],
  },
  {
    // Free text typed by the owner; color and warranty not specified.
    reference: t('iphone 17 pro 256'),
    cases: [
      { name: 'Akakçe family page', candidate: t('iPhone 17 Pro 256 GB', { brand: 'Apple' }), band: 'same', sameProduct: true },
      { name: 'Akakçe colored page', candidate: t('iPhone 17 Pro 256 GB Kozmik Turuncu', { brand: 'Apple' }), band: 'same', sameProduct: true },
      { name: 'Amazon', candidate: t('Apple iPhone 17 Pro 256 GB: 120 Hz’e kadar ProMotion teknolojisine sahip 6.3 inç ekran, A19 Pro Çip'), band: 'same', sameProduct: true },
      { name: 'Akakçe Pro Max', candidate: t('iPhone 17 Pro Max 256 GB', { brand: 'Apple' }), band: 'weak', sameProduct: false },
      { name: 'Amazon iPhone 17 (no Pro)', candidate: t('Apple iPhone 17 512 GB: ProMotion teknolojisine sahip 6.3 inç ekran, A19 Çip'), band: 'weak', sameProduct: false },
    ],
  },
  {
    // Reference read from the real IKEA page (2026-11-23): JSON-LD brand is the series "MORUM", so the
    // product reader sets brand IKEA and takes the richer H1 title. Candidates synthetic (Trendyol style).
    reference: t('MORUM yolluk, bej, 80x250 cm, dikdörtgen, düz dokuma, sentetik lifler', {
      brand: 'IKEA',
      category: 'IKEA > Ürünler > Ev Tekstili > Halılar > Yolluklar',
      price: 1499,
    }),
    cases: [
      { name: 'reseller, same', candidate: t('IKEA Morum Yolluk Halı İç/Dış Mekan Bej 80x250 cm', { price: 1899 }), band: 'same', sameProduct: true },
      { name: 'reseller, brand only in field', candidate: t('Morum Yolluk Dış Mekan Kullanıma Uygun 80x250 Bej', { brand: 'IKEA', price: 1799 }), band: 'same', sameProduct: true },
      { name: 'other size', candidate: t('IKEA MORUM Yolluk 80x150 cm Bej', { price: 999 }), band: 'near', sameProduct: true },
      { name: 'other color', candidate: t('IKEA MORUM Yolluk 80x250 cm Gri', { price: 1499 }), band: 'near', sameProduct: true },
      { name: 'other IKEA runner', candidate: t('IKEA LOHALS Yolluk 80x250 cm Naturel', { price: 1299 }), band: 'weak', sameProduct: false },
      { name: 'generic runner same size', candidate: t('Kaymaz Tabanlı Yolluk Halı 80x250 Bej', { price: 899 }), band: 'unrelated', sameProduct: false },
      { name: 'doormat', candidate: t('IKEA Kapı Önü Paspası Bej', { price: 299 }), band: 'unrelated', sameProduct: false },
    ],
  },
  {
    // Synthetic listings for the owner's Hepsiburada example (form-outdoor-plaj-semsiyesi-...-hediyeli).
    reference: t('Form Outdoor Plaj Şemsiyesi Şemsiye Kazığı Taşıma Çantası Hediyeli', { brand: 'Form Outdoor', price: 1299 }),
    cases: [
      { name: 'same brand, same type', candidate: t('Form Outdoor Plaj Şemsiyesi Kazıklı Çantalı', { price: 1249 }), band: 'near', sameProduct: true },
      { name: 'other brand umbrella', candidate: t('Sunfun Plaj Şemsiyesi UV Korumalı 200 cm', { brand: 'Sunfun', price: 1099 }), band: 'unrelated', sameProduct: false },
      { name: 'umbrella without brand', candidate: t('Plaj Şemsiyesi Rüzgar Dayanımlı Katlanabilir', { price: 899 }), band: 'unrelated', sameProduct: false },
      { name: 'umbrella stake', candidate: t('Şemsiye Kazığı Plaj İçin Sağlam', { price: 199 }), band: 'unrelated', sameProduct: false },
      { name: 'beach towel', candidate: t('Plaj Havlusu Peştemal 90x180', { price: 249 }), band: 'unrelated', sameProduct: false },
    ],
  },
  {
    // Synthetic shoe titles in the style of Trendyol/HB listings.
    reference: t("Nike Air Force 1 '07 Erkek Beyaz Spor Ayakkabı", { price: 4299 }),
    cases: [
      { name: 'same, other word order', candidate: t('Nike Air Force 1 07 Beyaz Erkek Sneaker', { price: 4199 }), band: 'same', sameProduct: true },
      { name: 'black colorway', candidate: t("Nike Air Force 1 '07 Erkek Siyah Spor Ayakkabı", { price: 4299 }), band: 'near', sameProduct: true },
      { name: 'women', candidate: t("Nike Air Force 1 '07 Kadın Beyaz Spor Ayakkabı", { price: 4299 }), band: 'near', sameProduct: true },
      { name: 'mid cut', candidate: t("Nike Air Force 1 Mid '07 Erkek Beyaz Spor Ayakkabı", { price: 4899 }), band: 'weak', sameProduct: false },
      { name: 'laces', candidate: t('Nike Air Force 1 Uyumlu Beyaz Ayakkabı Bağcığı', { price: 149 }), band: 'unrelated', sameProduct: false },
    ],
  },
  {
    // Synthetic IKEA titles; real article numbers to be added from captures.
    reference: t('IKEA BILLY Kitaplık, Beyaz, 80x28x202 cm', { price: 2499 }),
    cases: [
      { name: 'reseller, same', candidate: t('Ikea Billy Kitaplık Beyaz 80x28x202 cm', { price: 2999 }), band: 'same', sameProduct: true },
      { name: 'narrower', candidate: t('IKEA BILLY kitaplık, beyaz, 40x28x202 cm', { price: 1499 }), band: 'near', sameProduct: true },
      { name: 'other series at a similar price', candidate: t('IKEA HEMNES kitaplık, beyaz', { price: 3999 }), band: 'weak', sameProduct: false },
    ],
  },
  {
    // Synthetic Samsung titles with model codes.
    reference: t('Samsung Galaxy S25 Ultra 256GB Titanyum Siyah SM-S938BZKDTUR', { price: 64999 }),
    cases: [
      { name: 'same code, other color', candidate: t('Samsung Galaxy S25 Ultra 12 GB 256 GB Akıllı Telefon Titanyum Gri SM-S938BZTDTUR', { price: 64999 }), band: 'near', sameProduct: true },
      { name: 'same code base, no color', candidate: t('Samsung SM-S938B Galaxy S25 Ultra 256 GB', { price: 63999 }), band: 'same', sameProduct: true },
      { name: 'S25+ code', candidate: t('Samsung Galaxy S25+ 256GB Lacivert SM-S936BDBDTUR', { price: 49999 }), band: 'weak', sameProduct: false },
    ],
  },
  {
    // A brand of many look-alike boots, after the Tonny Black, LC Waikiki and FLO search pages (2026-11-29).
    reference: t('Tonny Black Kadın Kahverengi Kalın Poli Taban İçi Kürklü Süet Görünümlü Bot'),
    cases: [
      { name: 'seller adds a word of its own', candidate: t('Tonny Black Kadın Kahverengi Kalın Poli Taban İçi Kürklü Süet Görünümlü Bot Comfort'), band: 'same', sameProduct: true },
      { name: 'other colour, the brand\'s Black is no colour', candidate: t('Tonny Black Kadın Siyah Kalın Poli Taban İçi Kürklü Süet Görünümlü Bot'), band: 'near', sameProduct: true },
      { name: 'lined instead of fur-lined', candidate: t('Tonny Black Kadın Kahverengi Kalın Poli Taban İçi Astarlı Süet Görünümlü Günlük Bot'), band: 'weak', sameProduct: false },
    ],
  },
  {
    // Pet food: flavour and age are options of the line (owner's rulings, SPEC §0).
    reference: t('Pro Plan Sterilised Kısırlaştırılmış Somonlu Kedi Maması 10 kg'),
    cases: [
      { name: 'salmon written as fish', candidate: t('Pro Plan Kısırlaştırılmış Somon Balıklı Kedi Maması 10 kg'), band: 'same', sameProduct: true },
      { name: 'salmon and tuna', candidate: t('Pro Plan Sterilised Somonlu ve Ton Balıklı Kısırlaştırılmış Kedi Maması 10 kg'), band: 'near', sameProduct: true },
      { name: 'kitten food', candidate: t('Pro Plan Kitten Sterilised Somonlu Yavru Kedi Maması 10 kg'), band: 'near', sameProduct: true },
    ],
  },
  {
    // A book against sets of books, after the Amazon, Trendyol and PttAVM search pages (2026-11-29).
    reference: t('Atomic Habits: An Easy & Proven Way to Build Good Habits & Break Bad Ones', { category: 'Kitap > Kişisel Gelişim' }),
    cases: [
      { name: 'subtitle with no colon', candidate: t('Atomic Habits An Easy & Proven Way To Build Good Habits & Break Bad Ones'), band: 'same', sameProduct: true },
      { name: 'two books joined by &', candidate: t('The Power of Habit & Atomic Habits'), band: 'near', sameProduct: true },
      { name: 'a named set', candidate: t('The Psychology of Money, Atomic Habits: 2 Books Collection Set'), band: 'near', sameProduct: true },
    ],
  },
];
