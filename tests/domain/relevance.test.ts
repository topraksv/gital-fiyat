import { describe, expect, it } from 'vitest';
import { compareIdentities, extractIdentity, scoreOffers } from '../../src/domain/index.ts';
import type { Offer } from '../../src/domain/index.ts';
import { PARTIAL_LIMIT, SIMILAR_LIMIT } from '../../src/domain/offers/relevance.ts';

// Titles are real listings from the live pools in bench/live-2026-11-23.

const pair = (a: string, b: string) => compareIdentities(extractIdentity({ title: a }), extractIdentity({ title: b }));

describe('model codes', () => {
  it('two manufacturer codes of different product lines are different products', () => {
    const r = pair('Bosch Serie 4 SMS4HVI33E Bulaşık Makinesi', 'Bosch Serie 4 MUM58359 1000 W Mutfak Şefi inox');
    expect(r.sameProduct).toBe(false);
  });

  it('the same code letters with another number are another model', () => {
    const r = pair("De'Longhi Magnifica S ECAM22.110.B Tam Otomatik Kahve Makinesi", 'Delonghi Magnifica Start ECAM220.50.BG Tam Otomatik Kahve Makinesi');
    expect(r.sameProduct).toBe(false);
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
  });

  it('keeps products that are compatible with a platform or a property', () => {
    expect(accessory('Razer Barracuda X Chroma Siyah RGB PS5 Uyumlu 7.1 Sanal Surround Kablosuz Gaming Kulaklık')).toBe(false);
    expect(accessory('Tefal İndüksiyon Uyumlu Tava 24 cm')).toBe(false);
    expect(accessory('LEGO Technic Ferrari Daytona SP3 42143 - Yetişkinler için bir Süper Araba Modeli Yapım ve Sergileme Seti')).toBe(false);
    expect(accessory('Vichy Dercos Anti Dandruff Kuru Saçlar Için Kepek Karşıtı Şampuan 390 ml')).toBe(false);
    expect(accessory('Pampers Premium Care 4 Numara Bebek Bezi 104 Adet')).toBe(false);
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

  it('knows a brand sold under another name and a product line listed as a brand', () => {
    expect(extractIdentity({ title: 'Prima Premium Care 4 Numara 46 Adet Bebek Bezi' }).brand?.name).toBe('pampers');
    const timeless = extractIdentity({ title: "Paşabahçe Timeless 6'lı Su Bardağı" });
    expect(timeless.brand?.name).toBe('pasabahce');
    expect(timeless.keyTokens).toContain('timeless');
  });

  it('a diaper of another size is another product; another pack is the same product', () => {
    const ref = 'Pampers Premium Care 4 Numara Bebek Bezi 104 Adet';
    expect(pair(ref, 'Pampers Prima Premium Care Bebek Bezi, Beden 2 (4-8 kg), 224 Adet').sameProduct).toBe(false);
    const pack = pair(ref, 'Prima Premium Care Süper Paket 4 Numara 46 Adet Bebek Bezi');
    expect(pack.sameProduct).toBe(true);
    expect(pack.band).toBe('near');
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
  const ref = extractIdentity({ title: 'Karcher SC 2 EasyFix Buharlı Temizleyici', price: 6599 });
  const bandOf = (list: ReturnType<typeof scoreOffers>, title: string) => list.find((s) => s.offer.title === title)?.match.band;

  it('keeps the product, its alternatives and its accessories, and hides other kinds', () => {
    const titles = {
      same: 'Karcher SC 2 EasyFix Buharlı Temizlik Makinesi',
      alternative: 'Karcher SC 2 Deluxe EasyFix Buharlı Temizleyici',
      accessory: '2 Adet Karchr Easyfix Sc2 Sc3 Sc4 Sc5 Uyumlu Mikrofiber Mop Bezi',
      otherKind: 'Philips Airfryer 3000 Serisi NA350/03 9 lt Yağsız Fritöz',
      otherAccessory: 'Samsung Galaxy Watch 7 44Mm Ultra Dönüştürücü Kasa Koruyucu',
    };
    const scored = scoreOffers(ref, [
      offer(titles.same, 6999),
      offer(titles.alternative, 7100),
      offer(titles.accessory, 431),
      offer(titles.otherKind, 17818),
      offer(titles.otherAccessory, 359),
    ]);
    expect(bandOf(scored, titles.same)).toBe('same');
    expect(bandOf(scored, titles.alternative)).toBe('similar');
    expect(bandOf(scored, titles.accessory)).toBe('weak');
    expect(bandOf(scored, titles.otherKind)).toBe('unrelated');
    expect(bandOf(scored, titles.otherAccessory)).toBe('unrelated');
  });

  it('a "same product" at a fraction of its price is moved out of the same-product groups', () => {
    const cheap = 'Karcher Sc Serisi Için Tek Kullanımlık 15 Adet Bez Sc1 Sc2 Sc3 Sc4 Sc5 Tüm Easyfix Ve Delüx Modeller';
    const scored = scoreOffers(ref, [offer(cheap, 969)]);
    expect(bandOf(scored, cheap)).toBe('weak');
  });

  it('shows only the closest alternatives and partial matches', () => {
    const many = Array.from({ length: 40 }, (_, i) => offer(`Marka${i} Model${i} Buharlı Temizleyici`, 7000));
    const accessories = Array.from({ length: 30 }, (_, i) => offer(`Karcher SC2 Easyfix Uyumlu Yedek Mop Bezi Model${i}`, 300));
    const scored = scoreOffers(ref, [...many, ...accessories]);
    expect(scored.filter((s) => s.match.band === 'similar').length).toBeLessThanOrEqual(SIMILAR_LIMIT);
    expect(scored.filter((s) => s.match.band === 'weak').length).toBeLessThanOrEqual(PARTIAL_LIMIT);
  });
});
