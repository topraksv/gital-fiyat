import { describe, expect, it } from 'vitest';
import { decide, extractIdentity, feedbackKey, rankOffers, scoreOffers } from '../../src/domain/index.ts';
import type { ListingInput } from '../../src/domain/index.ts';
import { codeDifference } from '../../src/domain/matching/compare.ts';
import { writes } from '../../src/domain/matching/decide.ts';
import type { Offer } from '../../src/domain/index.ts';
import { GOLDEN } from '../fixtures/golden.ts';

const ref = () => extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });

describe('golden set', () => {
  for (const group of GOLDEN) {
    describe(group.reference.title, () => {
      for (const c of group.cases) {
        it(`${c.name} → ${c.band}`, () => {
          const r = decide(extractIdentity(group.reference), extractIdentity(c.candidate));
          const detail = `%${r.score} ${r.band} | ${r.reasons.map((x) => x.text).join('; ')}`;
          expect(r.band, detail).toBe(c.band);
        });
      }
    });
  }

  it('never lets a same-product offer fall below a different product', () => {
    for (const group of GOLDEN) {
      const ref = extractIdentity(group.reference);
      const results = group.cases.map((c) => decide(ref, extractIdentity(c.candidate)));
      const same = results.filter((r) => r.sameProduct).map((r) => r.score);
      const different = results.filter((r) => !r.sameProduct).map((r) => r.score);
      if (same.length && different.length) expect(Math.min(...same)).toBeGreaterThan(Math.max(...different));
    }
  });
});

describe("owner's ordering", () => {
  // same > other colour > the brand's other model > the rest; another brand's copy of it is not shown.
  it('holds for headphones', () => {
    const ref = extractIdentity({ title: 'Anker Soundcore X1 Kablosuz Kulaklık Siyah' });
    const of = (title: string) => decide(ref, extractIdentity({ title }));

    expect(of('Anker Soundcore X1 Kulaklık Siyah').score).toBe(100);
    const otherColor = of('Anker Soundcore X1 Kablosuz Kulaklık Beyaz');
    expect(otherColor).toMatchObject({ band: 'near', sameProduct: true });
    expect(otherColor.score).toBeLessThan(100);
    expect(of('Anker Soundcore Q20 Kablosuz Kulaklık Siyah').score).toBeLessThan(otherColor.score);
    expect(of('JBL Soundcore X1 Kablosuz Kulaklık Siyah').band).toBe('unrelated');
    expect(of('Siyah Telefon Kılıfı').band).toBe('unrelated');
  });
});

describe('signals beyond the title', () => {
  it('reads the color from the photo when the title has none', () => {
    const blue = decide(ref(), extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'blue' }));
    const orange = decide(ref(), extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'orange' }));
    expect(blue.band).toBe('near');
    expect(orange.band).toBe('same');
  });

  it("trusts a comparison site's page of the very item for a seller row whose title says too little, without naming the site", () => {
    const ref = extractIdentity({ title: 'IKEA MORUM yolluk, bej, 80x250 cm' });
    const title = 'Halı Yolluk 80x250 Bej';
    expect(decide(ref, extractIdentity({ title })).sameProduct).toBe(false);
    const r = decide(ref, extractIdentity({ title, groupConfirmed: 'Akakçe' }));
    expect(r.sameProduct).toBe(true);
    expect(r.reasons.some((x) => x.code === 'group')).toBe(true);
    expect(r.reasons.some((x) => x.text.includes('Akakçe'))).toBe(false);
  });
});

describe('ranking', () => {
  const offer = (id: string, title: string, price: number, shipping: number | null = 0): Offer => ({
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
    shipping,
    imageUrl: null,
    inStock: true,
    deliveryText: null,
    updatedAt: null,
    sellerCount: null,
    listing: { title, price },
    verified: false,
  });

  it('puts the cheapest same product first and similar products after', () => {
    const ranked = rankOffers(
      scoreOffers(ref(), [
        offer('a', 'iPhone 17 Pro Max 256 GB Kozmik Turuncu', 105999),
        offer('b', 'Apple iPhone 17 Pro 256GB Kozmik Turuncu', 99999, 50),
        offer('c', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 98499),
        offer('d', 'iPhone 17 Pro 256 GB Gümüş', 97000),
      ]),
    );
    expect(ranked.map((s) => s.offer.id)).toEqual(['c', 'b', 'd', 'a']);
    expect(ranked[1]?.netPrice).toBe(100049);
  });

  it('hides a same-product offer far below the others', () => {
    const scored = scoreOffers(ref(), [
      offer('a', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 98499),
      offer('b', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 99999),
      offer('c', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 101000),
      offer('d', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 39999),
    ]);
    expect(scored.find((s) => s.offer.id === 'd')?.match.band).toBe('unrelated');
  });
});

describe("the owner's verdicts and accepted differences", () => {
  const offer = (title: string, price: number) => ({
    id: title, sourceId: 's', sourceName: 'S', sourceKind: 'store' as const, seller: null, title, url: 'https://x.test/', price,
    memberPrice: null, memberProgram: null, shipping: 0, imageUrl: null, inStock: true, deliveryText: null, updatedAt: null,
    sellerCount: null, listing: { title, price }, verified: false,
  });

  it('applies "aynı" and "farklı" to the same pair in later searches', () => {
    const ref = extractIdentity({ title: 'Philips Airfryer XXL HD9650/90' });
    const offers = [offer('Philips Airfryer XXL HD9650/90 Siyah', 7000), offer('Philips Airfryer XXL HD9870/20', 9000), offer('Philips Airfryer XXL HD9650/90', 6900)];
    const feedback = [
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[0]!.title), verdict: 'different' as const },
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[1]!.title), verdict: 'same' as const },
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[2]!.title), verdict: 'same' as const },
    ];
    const [a, b, c] = scoreOffers(ref, offers, { feedback });
    expect(a?.match.sameProduct).toBe(false);
    expect(a?.match.band).toBe('similar');
    expect(a?.match.reasons[0]?.code).toBe('feedback');
    expect(b?.match.band).toBe('same');
    // A verdict that agrees with the reading adds nothing to it.
    expect(c?.match).toEqual(decide(ref, extractIdentity({ title: offers[2]!.title })));
  });

  it('does not penalize a difference the owner accepts', () => {
    const cand = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Gümüş' });
    expect(decide(ref(), cand).band).toBe('near');
    expect(decide(ref(), cand, { ignoreColor: true }).band).toBe('same');
  });

  it('uses the price of a membership the owner has', () => {
    const o = { ...offer('X', 1000), memberPrice: 900, memberProgram: 'Trendyol Plus', shipping: 30 };
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o], { memberships: ['Trendyol Plus'] })[0]?.netPrice).toBe(930);
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o])[0]?.netPrice).toBe(1030);
  });
});

describe('what decides a pair, axis by axis', () => {
  const pair = (a: string | ListingInput, b: string | ListingInput, options = {}) =>
    decide(extractIdentity(typeof a === 'string' ? { title: a } : a), extractIdentity(typeof b === 'string' ? { title: b } : b), options).reasons.map((r) => r.code);
  const fryer = 'Philips Airfryer XXL HD9650/90';
  const phone = 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu';
  const pet = 'Pro Plan Sterilised Kısırlaştırılmış';

  it('names the axis that differs, or is not written', () => {
    expect(pair(fryer, `${fryer} Refill`)).toEqual(['family', 'refill']);
    expect(pair(`${pet} Somonlu Kedi Maması 10 kg`, `${pet} Kedi Maması 10 kg`)).toEqual(['family', 'flavour-unstated']);
    expect(pair(`${phone} (Apple Türkiye Garantili)`, `${phone} (İthalatçı Garantili)`)).toEqual(['family', 'warranty']);
    expect(pair(phone, `${phone} Yenilenmiş`)).toEqual(['family', 'condition']);
    // Grams and millilitres are weights and volumes, compared across units.
    expect(pair('Nescafe Gold 200 gr', 'Nescafe Gold 100 gr')).toEqual(['family', 'weight']);
    expect(pair('Toz Şeker 1 kg', 'Toz Şeker 1000 g')).toEqual(['family']);
    expect(pair('Pınar Süt 1 lt', 'Pınar Süt 500 ml')).toEqual(['family', 'volume']);
    // A decimal is read whole, its fraction never as the value.
    expect(pair('The Ordinary Serum 7,25 ml', 'The Ordinary Serum 25 ml')).toEqual(['family', 'volume']);
    expect(pair('Royal Canin Mini Adult 1.25 kg', 'Royal Canin Mini Adult 25 kg')).toEqual(['family', 'weight']);
    expect(pair('Royal Canin Mini Adult 1.25 kg', 'Royal Canin Mini Adult 1250 g')).toEqual(['family']);
    expect(pair('Philips LED Ampul 8.25W E27', 'Philips LED Ampul 25W E27')).toEqual(['family', 'power']);
    // Three digits after a dot in millilitres, grams, litres or watts are thousands, as Turkish writes them.
    expect(pair('Fairy Bulaşık Deterjanı 1.000 ml', 'Fairy Bulaşık Deterjanı 1000 ml')).toEqual(['family']);
    expect(pair('Philips Su Isıtıcı 2.200 W', 'Philips Su Isıtıcı 2000 W')).toEqual(['family', 'power']);
    expect(pair('Nescafe Gold 1.000 gr', 'Nescafe Gold 500 gr')).toEqual(['family', 'weight']);
    expect(pair('Nescafe Gold 1.000 gr', 'Nescafe Gold 1000 gr')).toEqual(['family']);
    expect(pair('Hünkar Su Deposu 1.000 Lt', 'Hünkar Su Deposu 1000 Lt')).toEqual(['family']);
    // A title may write both units; a rate or a memory pair is no weight.
    expect(pair('Tefal Blender 600 ml', 'Tefal Blender 1.5 lt 600 ml')).toEqual(['family']);
    expect(pair('Philips Ütü DST5010 40g/dk Sürekli Buhar', 'Philips Ütü DST5010 160 g Şok Buhar')).toEqual(['family']);
    expect(pair('Redmi Note 14 8G+256G', 'Redmi Note 14 8G+128G')).not.toContain('weight');
    // A colour the dictionary has no name for ("Kahve") is the same as its family's name.
    expect(pair({ title: fryer, color: 'Kahve' }, `${fryer} Kahverengi`)).toEqual(['family']);
  });

  it('lets the owner accept an importer or a refurbished one', () => {
    expect(pair(`${phone} (Apple Türkiye Garantili)`, `${phone} (İthalatçı Garantili)`, { acceptImporter: true })).toEqual(['family']);
    expect(pair(phone, `${phone} Yenilenmiş`, { acceptRefurbished: true })).toEqual(['family']);
  });

  it('takes the same barcode or the same IKEA article number for the same product, and another number for another', () => {
    const gtin = '4006381333931';
    expect(pair({ title: 'Bosch Serie 6 Kurutma', gtin }, { title: 'Bambaşka Ürün Kılıf', gtin })).toEqual(['family']);
    expect(pair('IKEA BILLY Kitaplık 002.638.50 Beyaz', 'IKEA BILLY Kitaplık Siyah 002.638.50')).toEqual(['family', 'colour']);
    expect(pair('IKEA BILLY Kitaplık 002.638.50 Beyaz', 'IKEA BILLY Kitaplık 104.638.50 Beyaz')).toEqual(['family']);
  });

  it.each([
    // A platform code both share does not make the two one product.
    ['Lenovo IdeaPad 14AKP10 82XX001ATR', 'Lenovo ThinkBook 14AKP10 83AB002BTR', null],
    // Codes written with a separator and a suffix still tell a colour code from a model.
    ['Marka A-BC123456 Ürün', 'Marka ABC123459XY Ürün', 'variant'],
    ['Marka AB12XY9 Ürün', 'Marka AB13XY79Q Ürün', 'model'],
    ['Marka ABC123456 Ürün', 'Marka ABC123459 Ürün', 'variant'],
    ['Marka ABCD-123Z Ürün', 'Marka ABCD1234Z Ürün', null],
  ])('reads the codes of %s and %s as %s', (a, b, expected) => {
    expect(codeDifference(extractIdentity({ title: a }), extractIdentity({ title: b }))).toBe(expected);
  });

  it('finds a word written as part of another, or as one', () => {
    const w = (title: string, word: string) => writes(extractIdentity({ title }), word);
    expect(w('Volkswagen I.d.TM Buzz', 'i.d')).toBe(true);
    expect(w('Pro Plan', 'proplan')).toBe(true);
    expect(w('Pro Plan', 'proplanx')).toBe(false);
    expect(w('Pro', 'proplanx')).toBe(false);
  });
});
