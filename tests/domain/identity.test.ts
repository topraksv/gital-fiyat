import { describe, expect, it } from 'vitest';
import { extractIdentity } from '../../src/domain/identity/extract.ts';
import { normalizeGtin } from '../../src/domain/identity/codes.ts';
import { generateQueries } from '../../src/domain/query/generate.ts';
import { stripGifts } from '../../src/domain/identity/extract.ts';
import { normalizeText } from '../../src/domain/text/normalize.ts';

const id = (title: string, extra: Record<string, string | number | boolean> = {}) => extractIdentity({ title, ...extra });

describe('identity extraction from real titles (2026-11-23)', () => {
  it('reads an Akakçe seller title with importer warranty', () => {
    const i = id('Apple iPhone 17 Pro Max 256GB Abis (İthalatçı Garantili)');
    expect(i.brand?.name).toBe('apple');
    expect(i.category).toBe('phone');
    expect(i.modelTokens).toEqual(['iphone', '17', 'pro', 'max']);
    expect(i.discriminators).toEqual(['pro', 'max']);
    expect(i.attributes.storageGb).toBe(256);
    expect(i.color).toEqual({ raw: 'abis', family: 'blue' });
    expect(i.warranty).toBe('importer');
    expect(i.condition).toBe('new');
  });

  it('infers the brand from the series and removes the type words', () => {
    const i = id('iPhone 17 Pro 256 GB Akıllı Telefon Kozmik Turuncu');
    expect(i.brand).toMatchObject({ name: 'apple', source: 'series' });
    expect(i.modelTokens).toEqual(['iphone', '17', 'pro']);
    expect(i.color?.family).toBe('orange');
    // Trendyol's colour field can hold the variant's capacity: the title's colour is the one read.
    expect(id('Apple iPhone 18 Pro 2TB Burgundy', { color: '2 TB' }).color).toEqual(id('Apple iPhone 18 Pro 2TB Burgundy').color);
  });

  it('separates RAM from storage and reads the Apple part number', () => {
    const i = id('APPLE iPhone 17 Pro Max 256 GB Akıllı Telefon Derin Mavi MFYP4TU/A');
    expect(i.codes.apple).toMatchObject({ base: 'MFYP4', region: 'TU' });
    expect(i.modelTokens).toEqual(['iphone', '17', 'pro', 'max']);
    const j = id('APPLE iPhone 17 Pro 12 GB 256 GB Akıllı Telefon Mavi');
    expect(j.attributes).toMatchObject({ ramGb: 12, storageGb: 256 });
  });

  it('cuts the Amazon marketing tail but keeps the color written after it', () => {
    const i = id(
      "Apple iPhone 17 Pro Max 256 GB:ProMotion teknolojisine sahip 6.9 inç ekran, A19 Pro Çip, Pro Fusion Kamera Sistemi;Kozmik Turuncu",
    );
    expect(i.title).toBe('Apple iPhone 17 Pro Max 256 GB');
    expect(i.modelTokens).toEqual(['iphone', '17', 'pro', 'max']);
    expect(i.color?.raw).toBe('kozmik turuncu');
  });

  it('flags sponsored listings and drops phone chip names', () => {
    const i = id('Sponsorlu Reklam - Apple iPhone 18 Pro Max, 256 GB, A20 Pro Çip');
    expect(i.sponsored).toBe(true);
    expect(i.modelTokens).toEqual(['iphone', '18', 'pro', 'max']);
  });

  it('recognizes accessories', () => {
    expect(id('Torras Apple iPhone 17 Pro ile Uyumlu SlimFit MagSafe Kılıf, Turuncu').isAccessory).toBe(true);
    expect(id('Apple iPhone 17 Pro için MagSafe özellikli Silikon Kılıf - Gece Yarısı').isAccessory).toBe(true);
    expect(id('URUCHI Kamera Lens Koruyucu iPhone 17 Pro / 17 Pro Max ile Uyumlu').isAccessory).toBe(true);
    expect(id('Samsung Galaxy S25 Ultra 256 GB Kılıf Hediyeli').isAccessory).toBe(false);
  });

  it('reads official warranty phrasing variants', () => {
    expect(id('Apple iPhone 17 Pro Max 256GB Kozmik Turuncu - Apple Türkiye Garantili').warranty).toBe('official');
    expect(id('Apple iPhone 17 Pro Max 256 GB (Apple Türkiye Garantili) turuncu').warranty).toBe('official');
    expect(id('iPhone 17 Pro Max 256 GB Kozmik Turuncu').warranty).toBe('unknown');
  });

  it('reads condition', () => {
    expect(id('Apple iPhone 15 128 GB Siyah Yenilenmiş Ürün').condition).toBe('refurbished');
    expect(id('Dyson V15 Teşhir Ürünü').condition).toBe('display');
  });

  it('does not take the color word "Mavi" for the brand unless it leads the title', () => {
    expect(id('Apple iPhone 15 (256 GB) - Mavi').brand?.name).toBe('apple');
    expect(id('Mavi Erkek Jean Pantolon Mavi').brand?.name).toBe('mavi');
  });

  it('reads clothing and furniture listings', () => {
    const shoe = id("Nike Air Force 1 '07 Erkek Beyaz Spor Ayakkabı");
    expect(shoe).toMatchObject({ category: 'shoes', modelTokens: ['air', 'force', '1', '07'] });
    expect(shoe.attributes.gender).toBe('men');
    const shelf = id('IKEA BILLY Kitaplık, Beyaz, 80x28x202 cm');
    expect(shelf).toMatchObject({ category: 'furniture', modelTokens: ['billy'] });
    expect(shelf.attributes.dimensions).toBe('28x80x202');
  });

  it('validates GTIN check digits', () => {
    expect(normalizeGtin('4006381333931')).toBe('04006381333931');
    expect(normalizeGtin('4006381333932')).toBeNull();
    expect(normalizeGtin('123')).toBeNull();
  });
});

describe('query generation', () => {
  it('builds brand + model + capacity, then looser queries', () => {
    const queries = generateQueries(id('Apple iPhone 17 Pro 256GB Kozmik Turuncu (İthalatçı Garantili)'));
    expect(queries.map((q) => q.text)).toEqual(['Apple iPhone 17 Pro 256 GB', 'iPhone 17 Pro 256 GB', 'Apple iPhone 17 Pro']);
  });

  it('adds the manufacturer code when present', () => {
    const queries = generateQueries(id('APPLE iPhone 17 Pro 256 GB Akıllı Telefon Kozmik Turuncu MG8H4TU/A'));
    expect(queries.at(-1)).toEqual({ kind: 'code', text: 'MG8H4TU/A' });
  });

  it('works for free text', () => {
    expect(generateQueries(id('iphone 17 pro 256'))[0]?.text).toBe('Apple iphone 17 pro 256 GB');
    // The word before the type is both the unknown brand's place and a model word: it is written once.
    expect(generateQueries(id('kapsül kahve makinesi'))[0]?.text).toBe('kapsül kahve makinesi');
  });
});

describe('types, gifts and brands (v2)', () => {
  it('drops gifts before reading the type', () => {
    expect(stripGifts(normalizeText('Form Outdoor Plaj Şemsiyesi Şemsiye Kazığı Taşıma Çantası Hediyeli'))).toBe('form outdoor plaj semsiyesi');
    expect(stripGifts(normalizeText('Galaxy S25 Ultra 256GB Kılıf + Ekran Koruyucu Hediyeli'))).toBe('galaxy s25 ultra 256gb');
    expect(stripGifts(normalizeText('iPhone 17 Pro Max Kılıf Hediyeli'))).toBe('iphone 17 pro max');
  });

  it('takes the first type in the title, not a bundled extra', () => {
    const u = id('Form Outdoor Plaj Şemsiyesi Şemsiye Kazığı Taşıma Çantası Hediyeli', { brand: 'Form Outdoor' });
    expect(u.productType?.id).toBe('umbrella');
    expect(u.isAccessory).toBe(false);
    expect(u.brand).toMatchObject({ name: 'form outdoor', verified: true }); // Akakçe's brand list knows it
  });

  it('recognizes an accessory written after its product', () => {
    expect(id('Araç İçi Telefon Tutucu Mıknatıslı').isAccessory).toBe(true);
    expect(id('Şemsiye Kazığı Plaj İçin Sağlam').isAccessory).toBe(true);
    expect(id('Plaj Şemsiyesi Şemsiye Kazığı Dahil').isAccessory).toBe(false);
  });

  it('reads the type from the breadcrumb, plural included', () => {
    const r = id('MORUM yolluk, bej, 80x250 cm, dikdörtgen, düz dokuma, sentetik lifler', {
      brand: 'IKEA',
      category: 'IKEA > Ürünler > Ev Tekstili > Halılar > Yolluklar',
    });
    expect(r.productType?.id).toBe('rug');
    expect(r.keyTokens).toEqual(['morum']);
    expect(r.attributes.dimensions).toBe('80x250');
    expect(generateQueries(r)[0]?.text).toBe('IKEA MORUM yolluk 80x250');
    // The breadcrumb names the kind the title leaves out; the query keeps the title's own word for it.
    const food = id('Royal Canin Poodle Adult - Poodle Maması 3 kg', { brand: 'Royal Canin', category: 'Pet Shop > Köpek Maması' });
    expect(food.productType?.id).toBe('dog-food');
    expect(generateQueries(food)[0]?.text).toBe('Royal Canin Poodle Maması 3 kg');
    expect(id('Pro Plan Sterilised Somonlu Kedi Maması 10 kg').productType?.id).toBe('cat-food');
  });

  it('keeps an unconfirmed brand field as a model word', () => {
    const r = id('MORUM yolluk, bej', { brand: 'MORUM' });
    expect(r.brand?.verified).toBe(true);
    const s = id('Bej Dikdörtgen Yolluk Halı MORUM Serisi', { brand: 'MORUM' });
    expect(s.brand?.verified).toBe(false);
    expect(s.keyTokens).toContain('morum');
  });

  it('does not take a color word for a type', () => {
    expect(id('Krem Rengi Örgü Kazak').productType?.id).toBe('knitwear');
    // Nor a word inside a feature ("Taşma Önleyici" folds to the word for a collar); a metal is a colour.
    const okka = id('Arzum OK004 Okka Minio Türk Kahvesi Makinesi Taşma Önleyici Sistem 4 Fincan Kapasiteli Bakır');
    expect(okka.productType?.id).toBe('coffee-machine');
    expect(okka.color?.family).toBe('copper');
    // A book's barcode makes it a book, whatever its title says.
    expect(id('Nutuk (Mustafa Kemal Atatürk)', { gtin: '9789759914288' }).productType?.id).toBe('book');
  });
});

describe('reading what decides the group (2026-11-29)', () => {
  it('tells a part or a listing made for other models from the product', () => {
    expect(id('Xiaomi Mi Vacuum S10T Robot Süpürge Sağ Tekerlek').isAccessory).toBe(true);
    expect(id('Xiaomi S10T Robot Süpürge Fan Motoru').isAccessory).toBe(true);
    expect(id('İcanpares Bosch Uyumlu BBS711ANM, BBS711TR, BBS711W, BBS712A Şarjlı Dikey Süpürge Duvar Askı Aparatı').isAccessory).toBe(true);
    expect(id('Xiaomi Mi Robot Vacuum S10T Robot Süpürge').isAccessory).toBe(false);
    // "İçin" after who uses it, and a type head written without its suffix, are the product.
    expect(id('PUMA Suede Xl Spor Ayakkabı Erkekler İçin Kauçuk Tabanlı Süet Malzeme ile Konforlu Tasarım - Siyah').isAccessory).toBe(false);
    expect(id('Prima Premium Care Külot Bez Ultra Fırsat Paketi 4 Numara 88 Adet Bebek Bezi').isAccessory).toBe(false);
    expect(id('Arzum OK004 Okka Minio Rezistans Orjinal').isAccessory).toBe(true);
  });

  it('reads a pack written as a count of packs or a count times a weight', () => {
    expect(id('Prima Premium Care Külot Bez 4 Numara 88 Adet Bebek Bezi (2 paketi)').packCount).toBe(176);
    const food = id('Royal Canin Poodle Yetişkin Köpek Maması 2 x 3 KG');
    expect(food).toMatchObject({ packCount: 2, attributes: { capacityKg: 3 }, nameTokens: ['poodle', 'yetiskin'] });
    expect(id('Nescafe Xpress Vanilla Soğuk Kahve 24x250 ML')).toMatchObject({ packCount: 24, attributes: { volumeMl: 250 } });
    // Said twice, it is one count.
    expect(id("Fairy Bulaşık Makinesi Kapsülü 4'lü Paket 4 Adet").packCount).toBe(4);
    // A letter size goes, the same letter inside a word stays.
    expect(id('Defacto Standart Fit Kapüşonlu Sweatshirt Antrasit S').nameTokens[0]).toBe('standart');
  });

  it('reads what is sold with the product, not as the product', () => {
    expect(id('Philips Airfryer Xxl Connected Fritöz Siyah 5000 SERİ + Dijital Mutfak Tartısı Hediye').bundle).toBe(true);
    expect(id('Oral-B Diş Eti Bakımı Derinlemesine Temizlik Diş Macunu 65 ML + Diş Fırçası').bundle).toBe(true);
    const shaver = id('Philips OneBlade QP2724/20 Tıraş Makinesi + 2 Yedek Bıçak');
    expect(shaver).toMatchObject({ bundle: true, isAccessory: false });
    expect(id('Xiaomi Redmi Note 14 Pro+ 5G 256 GB').bundle).toBe(false);
    // The gift goes, the colour before it stays.
    expect(id('Apple iPhone 17 Pro 256 GB Kozmik Turuncu Kılıf Hediyeli').color?.family).toBe('orange');
  });

  it('reads the model name from the clause that names it, not from a code alone', () => {
    expect(id('LOGITECH 910-006929, MX Anywhere 3S, Siyah, Bluetooth, 8000dpi, Lazer, Mouse').nameTokens).toEqual(['mx', 'anywhere', '3s']);
  });
});
