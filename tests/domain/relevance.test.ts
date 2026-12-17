import { describe, expect, it } from 'vitest';
import { extractIdentity, scoreOffers } from '../../src/domain/index.ts';
import type { Offer } from '../../src/domain/index.ts';
import { decide } from '../../src/domain/matching/decide.ts';
import { modelRows, namesAProduct } from '../../src/domain/offers/models.ts';
import { applyRelevance, OTHER_MODEL_LIMIT } from '../../src/domain/offers/relevance.ts';
import { judgeOffers } from '../../src/domain/offers/score.ts';

// Titles are real listings from the live pools in bench/live-2026-11-23.

const pair = (a: string, b: string) => decide(extractIdentity({ title: a }), extractIdentity({ title: b }));

describe('model codes', () => {
  it('two manufacturer codes of different product lines are different products', () => {
    const r = pair('Bosch Serie 4 SMS4HVI33E Bulaşık Makinesi', 'Bosch Serie 4 MUM58359 1000 W Mutfak Şefi inox');
    expect(r.sameProduct).toBe(false);
  });

  it('the same code letters with another number are another model', () => {
    const r = pair("De'Longhi Magnifica S ECAM22.110.B Tam Otomatik Kahve Makinesi", 'Delonghi Magnifica Start ECAM220.50.BG Tam Otomatik Kahve Makinesi');
    expect(r.sameProduct).toBe(false);
    // A digit run on is another number; written apart it is a colour's code.
    const okka = 'Arzum OK004 Okka Minio Türk Kahvesi Makinesi Bakır';
    expect(pair(okka, 'Arzum OK0047 Okka Barista Compact Otomatik Espresso Makinesi').sameProduct).toBe(false);
    expect(pair(okka, 'Arzum Okka Minio OK004-54 Sorgül Buğdayı Türk Kahve Makinesi').sameProduct).toBe(true);
  });

  it('a series number is not a model name', () => {
    const r = pair('Philips 3000 Serisi Hava Temizleyici AC0830/10', 'Philips Airstyler 3000, 3 Stil Eki, 800G Sıcak Hava Fırçası');
    expect(r.sameProduct).toBe(false);
  });
});

describe('accessories made for the product', () => {
  const accessory = (title: string) => extractIdentity({ title }).isAccessory;

  it('reads "X ile uyumlu Y", "X için", "yedek" and part head nouns', () => {
    expect(accessory('Zyga Jbl Ile Uyumlu Kulaklık Pedi Süngeri pad Tune T500bt 510bt 520bt T560bt T600')).toBe(true);
    expect(accessory('2 Adet Karchr Easyfix Sc2 Sc3 Sc4 Sc5 Uyumlu Mikrofiber Mop Bezi')).toBe(true);
    expect(accessory('Karcher Easyfix Sc 2, Sc 3, Sc 4, Sc 5 Zemin Başlığı ile Uyumlu 5 Mikrofiber Bez Seti')).toBe(true);
    expect(accessory('SC 2 Easyfix Buharlı Temizleme Makinesi Cam Silme Aparatı Karcher ile Uyumlu')).toBe(true);
    expect(accessory('PHILIPS OneBlade QP220/51 Yedek Bıçak, 2\'li Paket, Tüm OneBlade Gövdeleriyle Uyumlu')).toBe(true);
    expect(accessory('Samsung Galaxy Watch 7 44Mm Ultra Dönüştürücü Kasa Koruyucu')).toBe(true);
    expect(accessory('Dyson V15 Detect Slim Absolute 4000MAH Pil Dikey Süpürge Batarya')).toBe(true);
    // A part noun right after the type, in its possessive form, though the title runs on past it.
    expect(accessory('Karcher Sc 3 Easyfix Buharlı Temizlik Makinesi Kireç Kartuşu SC3 Kartu')).toBe(true);
    expect(accessory('Xiaomi Mi Robot Vacuum S10T 7000 mAh Robot Süpürge Bataryası 14.4 V Li')).toBe(true);
  });

  it('keeps products that are compatible with a platform or a property', () => {
    expect(accessory('Razer Barracuda X Chroma Siyah RGB PS5 Uyumlu 7.1 Sanal Surround Kablosuz Gaming Kulaklık')).toBe(false);
    expect(accessory('Tefal İndüksiyon Uyumlu Tava 24 cm')).toBe(false);
    expect(accessory('LEGO Technic Ferrari Daytona SP3 42143 - Yetişkinler için bir Süper Araba Modeli Yapım ve Sergileme Seti')).toBe(false);
    expect(accessory('Vichy Dercos Anti Dandruff Kuru Saçlar Için Kepek Karşıtı Şampuan 390 ml')).toBe(false);
    expect(accessory('Pampers Premium Care 4 Numara Bebek Bezi 104 Adet')).toBe(false);
    expect(accessory('TR-8700 Saç Sakal Tıraş Makinesi Siyah Batarya Enerjili')).toBe(false);
    // A bundle with spares is still the machine.
    expect(accessory('Karcher Buharlı Temizleyici Sc 2 Easyfix Super Kit+Cam Başlığı ve Yedek Temizlik Seti')).toBe(false);
  });

  it('a filter carrying the product code is still not the product', () => {
    const r = pair('Philips 3000 Serisi Hava Temizleyici AC0830/10', 'PURMED Philips 800i Serisi - AC0830, AC0850, FY0293/30 Uyumlu Hepa + Karbon Hava Temizleyici Filtresi');
    expect(r.sameProduct).toBe(false);
  });
});

describe('model names, brands and sizes', () => {
  it('an everyday word between model words is part of the model name', () => {
    expect(pair('Logitech MX Master 3S Kablosuz Mouse Grafit', 'Kursan Logitech Mx Anywhere 3s Sessiz Kompakt Kablosuz Mouse').sameProduct).toBe(false);
  });

  it("a book's title word that is also a brand is still its title", () => {
    const book = extractIdentity({ title: 'Atomic Habits: An Easy & Proven Way to Build Good Habits', gtin: '9781847941831' });
    expect(decide(book, extractIdentity({ title: 'Ignite Your Drive: Daily Habits For Lasting Motivation' })).group).toBe('hidden');
    expect(decide(book, extractIdentity({ title: 'Atomic Habits - James Clear' })).group).toBe('same');
  });

  it('knows a brand sold under another name and a product line listed as a brand', () => {
    expect(extractIdentity({ title: 'Prima Premium Care 4 Numara 46 Adet Bebek Bezi' }).brand?.name).toBe('pampers');
    const timeless = extractIdentity({ title: "Paşabahçe Timeless 6'lı Su Bardağı" });
    expect(timeless.brand?.name).toBe('pasabahce');
    expect(timeless.keyTokens).toContain('timeless');
  });

  it('another size or colour of the product is its option; one that leaves the colour out is the product, unconfirmed', () => {
    const ref = 'Pampers Premium Care 4 Numara Bebek Bezi 104 Adet';
    expect(pair(ref, 'Pampers Prima Premium Care Bebek Bezi, Beden 2 (4-8 kg), 224 Adet')).toMatchObject({ sameProduct: true, band: 'near' });
    expect(pair(ref, 'Prima Premium Care Süper Paket 4 Numara 46 Adet Bebek Bezi')).toMatchObject({ sameProduct: true, band: 'near' });
    const mouse = 'Logitech MX Master 3S Kablosuz Mouse Grafit';
    expect(pair(mouse, 'Logitech MX Master 3S Kablosuz Mouse Siyah').band).toBe('near');
    expect(pair(mouse, 'Logitech MX Master 3S Kablosuz Mouse Grafit')).toMatchObject({ band: 'same', confidence: 'high' });
    expect(pair(mouse, 'Logitech MX Master 3S Kablosuz Mouse')).toMatchObject({ band: 'same', confidence: 'medium' });
    const set = pair('Philips Airfryer Xxl Connected Fritöz Siyah 5000 Seri', 'Philips Airfryer Xxl Connected Fritöz Siyah 5000 SERİ + Dijital Mutfak Tartısı Hediye');
    expect(set.band).toBe('near');
    expect(set.reasons.map((r) => r.text)).toContain('Set içeriği farklı');
  });

  it('a colour name the dictionary does not know is stated by a listing that writes it', () => {
    // The searched page names its colour in its own field; the listings have only their titles.
    const ref = extractIdentity({ title: 'Arzum AR3149 Teacharm Çay Makinesi', color: 'Sorgül Buğdayı' });
    const of = (title: string) => decide(ref, extractIdentity({ title }));
    expect(of('Arzum AR3149 Teacharm Çay Makinesi, Sorgül Buğdayı')).toMatchObject({ band: 'same', confidence: 'high' });
    expect(of('ARZUM AR3149 Teacharm Çay Makinesi')).toMatchObject({ band: 'same', confidence: 'medium' });
  });
});

describe('pool-level relevance', () => {
  let n = 0;
  const offer = (title: string, price: number | null): Offer => {
    const id = `t${n++}`;
    return {
      id,
      sourceId: 'test',
      sourceName: 'Test',
      sourceKind: 'store',
      seller: null,
      title,
      url: `https://example.com/${id}`,
      price,
      memberPrice: null,
      memberProgram: null,
      shipping: null,
      imageUrl: null,
      inStock: true,
      deliveryText: null,
      updatedAt: null,
      sellerCount: null,
      listing: { title, price },
      verified: false,
    };
  };
  const ref = () => extractIdentity({ title: 'Karcher SC 2 EasyFix Buharlı Temizleyici', price: 6599 });
  const bandOf = (list: ReturnType<typeof scoreOffers>, title: string) => list.find((s) => s.offer.title === title)?.match.band;

  it('an everyday English word of the model name counts when a fair share of the listings write it', () => {
    const crib = extractIdentity({ title: 'adidas Samba Crib Unisex Beyaz Spor Ayakkabı', price: 2599 });
    const og = 'adidas SAMBA OG C Beyaz Unisex Çocuk Sneaker IE3677';
    const scored = scoreOffers(crib, [
      ...['adidas Samba Crib Bebek Spor Ayakkabı', 'adidas Samba Crib Çocuk Günlük Ayakkabı', 'SAMBA CRIB Bebek Beyaz'].map((t) => offer(t, 2500)),
      ...[og, 'adidas SAMBA OG Unisex Günlük Ayakkabı', 'adidas Samba OG Siyah Sneaker', 'adidas Samba OG W Beyaz', 'adidas Samba OG J Beyaz'].map((t) => offer(t, 2600)),
    ]);
    expect(bandOf(scored, 'adidas Samba Crib Çocuk Günlük Ayakkabı')).toBe('same');
    expect(bandOf(scored, og)).not.toBe('same');
  });

  it('keeps the product and hides its other models, accessories and other kinds', () => {
    const titles = {
      same: 'Karcher SC 2 EasyFix Buharlı Temizlik Makinesi',
      otherModel: 'Karcher SC 2 Deluxe EasyFix Buharlı Temizleyici',
      accessory: '2 Adet Karchr Easyfix Sc2 Sc3 Sc4 Sc5 Uyumlu Mikrofiber Mop Bezi',
      otherKind: 'Philips Airfryer 3000 Serisi NA350/03 9 lt Yağsız Fritöz',
      otherAccessory: 'Samsung Galaxy Watch 7 44Mm Ultra Dönüştürücü Kasa Koruyucu',
    };
    const scored = scoreOffers(ref(), [
      offer(titles.same, 6999),
      offer(titles.otherModel, 7100),
      offer(titles.accessory, 431),
      offer(titles.otherKind, 17818),
      offer(titles.otherAccessory, 359),
    ]);
    expect(bandOf(scored, titles.same)).toBe('same');
    for (const title of [titles.otherModel, titles.accessory, titles.otherKind, titles.otherAccessory]) expect(bandOf(scored, title), title).toBe('unrelated');
  });

  it('hides a lone listing of the product far under the rest, not a campaign several sellers share', () => {
    const lone = 'Karcher SC2 Easyfix Buharlı Temizleyici';
    const scored = scoreOffers(ref(), [offer('Karcher SC 2 EasyFix Buharlı Temizleyici', 6999), offer('Karcher SC 2 EasyFix Buharlı Temizlik Makinesi', 7200), offer(lone, 2100)]);
    expect(bandOf(scored, lone)).toBe('unrelated');
    const campaign = scoreOffers(ref(), [
      offer('Karcher SC 2 EasyFix Buharlı Temizleyici', 3000),
      offer('Karcher SC2 Easyfix Buharlı Temizleyici', 3100),
      offer('Karcher SC 2 EasyFix Buharlı Temizlik Makinesi', 7200),
    ]);
    expect(campaign.every((s) => s.match.band === 'same')).toBe(true);
    // Two fakes do not cover each other, and another option is judged among its own listings.
    const run = ['Karcher SC 2 EasyFix Buharlı Temizleyici', 'Karcher SC2 Easyfix Buharlı Temizleyici', 'Karcher SC 2 EasyFix Buharlı Temizlik Makinesi'];
    const fakes = scoreOffers(ref(), [offer(run[0] as string, 2000), offer(run[1] as string, 3700), ...[6999, 7100, 7200, 7300].map((p) => offer(run[2] as string, p))]);
    expect(fakes.find((s) => s.netPrice === 2000)?.match.band).toBe('unrelated');
    const yellow = extractIdentity({ title: 'Karcher SC 2 EasyFix Buharlı Temizleyici Sarı', price: 6599 });
    const white = scoreOffers(yellow, [1500, 6999, 7100, 7200].map((p) => offer('Karcher SC 2 EasyFix Buharlı Temizleyici Beyaz', p)));
    expect(white.map((s) => s.match.band)).toEqual(['unrelated', 'near', 'near', 'near']);
  });

  it('shows the closest other models only when the product is scarce and its kind is crowded', () => {
    // The two closest by their words come last, so only a sort by content keeps them.
    const closest = ['Karcher SC 2 Deluxe EasyFix Buharlı Temizleyici', 'Karcher SC 2 Plus EasyFix Buharlı Temizleyici'];
    const others = [...Array.from({ length: 20 }, (_, i) => offer(`Karcher SC ${i + 3} Premium Buharlı Temizleyici`, 9000 + i)), ...closest.map((t) => offer(t, 9100))];
    const scarce = scoreOffers(ref(), [offer('Karcher SC 2 EasyFix Buharlı Temizleyici', 6999), ...others]);
    expect(scarce.filter((s) => s.match.band === 'weak')).toHaveLength(OTHER_MODEL_LIMIT);
    for (const title of closest) expect(bandOf(scarce, title), title).toBe('weak');
    // A match that measured none of its words is taken to share none: it goes before those that share some.
    const unmeasured = judgeOffers(ref(), [offer('Karcher SC 2 EasyFix Buharlı Temizleyici', 6999), ...others]).map((s) => (closest.includes(s.offer.title) ? { ...s, match: { ...s.match, contentF1: undefined } } : s));
    const hidden = applyRelevance(ref(), unmeasured);
    for (const title of closest) expect(bandOf(hidden, title), title).toBe('unrelated');
    expect(hidden.filter((s) => s.match.band === 'weak')).toHaveLength(OTHER_MODEL_LIMIT);
    const found = ['Karcher SC 2 EasyFix Buharlı Temizleyici', 'Karcher SC 2 EasyFix Buharlı Temizlik Makinesi', 'Karcher SC2 Easyfix Buharlı Temizleyici'].map((t) => offer(t, 6999));
    expect(scoreOffers(ref(), [...found, ...others]).filter((s) => s.match.band === 'weak')).toHaveLength(0);
  });

  it('typed text lists one row per model, the most sold first, without parts and with an honest cheapest price', () => {
    expect(namesAProduct('anneme hediye')).toBe(false);
    expect(namesAProduct('buharlı temizleyici')).toBe(true);
    const text = extractIdentity({ title: 'karcher buharlı temizleyici' });
    const sold = (title: string, price: number, seller: string) => ({ ...offer(title, price), seller });
    const pool = [
      sold('Karcher SC 3 EasyFix Buharlı Temizleyici', 9500, 'A'),
      sold('Karcher SC 2 EasyFix Buharlı Temizleyici', 2000, 'B'),
      ...[6999, 7100, 7200].map((p, i) => sold('Karcher SC 2 EasyFix Buharlı Temizleyici Sarı', p, `S${i}`)),
      sold('Karcher Sc 3 Easyfix Buharlı Temizlik Makinesi Kireç Kartuşu', 639, 'C'),
    ];
    const rows = modelRows(text, scoreOffers(text, pool));
    expect(rows.map((r) => [r.title, r.stores, r.offers, r.cheapest.netPrice])).toEqual([
      ['Karcher SC 2 EasyFix Buharlı Temizleyici', 4, 4, 6999],
      ['Karcher SC 3 EasyFix Buharlı Temizleyici', 1, 1, 9500],
    ]);
  });

  it('typed text holds a row to the model and the options it writes', () => {
    const text = extractIdentity({ title: 'iphone 16 pro 256 gb' });
    const titles = ['Apple iPhone 16 Pro 256 GB Siyah', 'Apple iPhone 16 Pro Max 256 GB Siyah', 'Apple iPhone 16 Pro 128 GB Siyah', 'Apple iPhone 16 Pro 256 GB Siyah Yenilenmiş'];
    const rows = modelRows(text, scoreOffers(text, titles.map((t) => offer(t, 70000))));
    expect(rows.map((r) => r.title)).toEqual(['Apple iPhone 16 Pro 256 GB Siyah']);
    const tips = extractIdentity({ title: 'anker powerbank 20000' });
    expect(modelRows(tips, scoreOffers(tips, [offer('Anker PowerCore 20000 mAh Powerbank', 1200)]))).toHaveLength(1);

    const listed = (title: string, pool: [string, number | null][]) => {
      const typed = extractIdentity({ title });
      return modelRows(typed, scoreOffers(typed, pool.map(([t, price]) => offer(t, price)))).map((r) => r.title);
    };
    // A counted feature it writes is held to, one a listing leaves out is not; a colour, a brand, a kind and a model's words are held to as well.
    expect(listed('çift kişilik nevresim takımı', [['Taç Çift Kişilik Nevresim Takımı Pamuk', 900], ['Taç Tek Kişilik Nevresim Takımı Pamuk', 700], ['Özdilek Nevresim Takımı Saten', 800]])).toEqual([
      'Özdilek Nevresim Takımı Saten',
      'Taç Çift Kişilik Nevresim Takımı Pamuk',
    ]);
    expect(listed('iphone 16 pro siyah', [['Apple iPhone 16 Pro 256 GB Siyah', 70000], ['Apple iPhone 16 Pro 256 GB Mavi', 71000], ['Apple iPhone 15 Pro 256 GB Siyah', 60000]])).toEqual(['Apple iPhone 16 Pro 256 GB Siyah']);
    expect(listed('karcher', [['Karcher SC 2 EasyFix Buharlı Temizleyici', 6999], ['Bosch Serie 4 Dikey Süpürge', 5000]])).toEqual(['Karcher SC 2 EasyFix Buharlı Temizleyici']);
    expect(listed('apple iphone 16 pro', [['Apple iPhone 16 Pro 256 GB Siyah', 70000], ['Samsung iPhone 16 Pro 256 GB Siyah', 71000]])).toEqual(['Apple iPhone 16 Pro 256 GB Siyah']);
    expect(listed('karaca tencere', [['Karaca Bio Diamond Tencere Seti 7 Parça', 5000], ['Karaca Bio Diamond Tencere 24 cm', 2000]])).toEqual(['Karaca Bio Diamond Tencere 24 cm']);
    // A model nobody prices is no row; of rows alike in stores and offers, the cheapest leads.
    expect(
      listed('karcher buharlı temizleyici', [
        ['Karcher SC 2 EasyFix Buharlı Temizleyici', null],
        ['Karcher SC 5 EasyFix Buharlı Temizleyici', 9000],
        ['Karcher SC 4 EasyFix Buharlı Temizleyici', 8000],
      ]),
    ).toEqual(['Karcher SC 4 EasyFix Buharlı Temizleyici', 'Karcher SC 5 EasyFix Buharlı Temizleyici']);
  });
});
