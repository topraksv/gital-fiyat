import { describe, expect, it } from 'vitest';
import { compareIdentities, extractIdentity, feedbackKey, rankOffers, scoreOffers } from '../../src/domain/index.ts';
import type { Offer } from '../../src/domain/index.ts';
import { GOLDEN } from '../fixtures/golden.ts';

describe('golden set', () => {
  for (const group of GOLDEN) {
    describe(group.reference.title, () => {
      const ref = extractIdentity(group.reference);
      for (const c of group.cases) {
        it(`${c.name} → ${c.band}`, () => {
          const r = compareIdentities(ref, extractIdentity(c.candidate));
          const detail = `%${r.score} ${r.band} | ${r.reasons.map((x) => x.text).join('; ')}`;
          expect(r.band, detail).toBe(c.band);
          expect(r.sameProduct, detail).toBe(c.sameProduct);
        });
      }
    });
  }

  it('never lets a same-product offer fall below a different product', () => {
    for (const group of GOLDEN) {
      const ref = extractIdentity(group.reference);
      const results = group.cases.map((c) => compareIdentities(ref, extractIdentity(c.candidate)));
      const same = results.filter((r) => r.sameProduct).map((r) => r.score);
      const different = results.filter((r) => !r.sameProduct).map((r) => r.score);
      if (same.length && different.length) expect(Math.min(...same)).toBeGreaterThan(Math.max(...different));
    }
  });
});

describe("owner's ordering", () => {
  // same > other brand label > other color > same brand other product > other product same color
  it('holds for headphones', () => {
    const hash = 'f0e1d2c3b4a59687';
    const ref = extractIdentity({ title: 'Anker Soundcore X1 Kablosuz Kulaklık Siyah', imageHash: hash });
    const score = (title: string, imageHash?: string) =>
      compareIdentities(ref, extractIdentity({ title, imageHash: imageHash ?? null })).score;

    const same = score('Anker Soundcore X1 Kulaklık Siyah', hash);
    const rebrand = score('JBL Soundcore X1 Kablosuz Kulaklık Siyah', hash);
    const otherColor = score('Anker Soundcore X1 Kablosuz Kulaklık Beyaz');
    const sameBrandOtherProduct = score('Anker Powerbank 20000 mAh Beyaz');
    const otherProductSameColor = score('Siyah Telefon Kılıfı');

    expect(same).toBe(100);
    expect(rebrand).toBeLessThan(same);
    expect(otherColor).toBeLessThan(rebrand);
    expect(sameBrandOtherProduct).toBeLessThan(otherColor);
    expect(otherProductSameColor).toBeLessThan(sameBrandOtherProduct);
  });
});

describe('signals beyond the title', () => {
  it('confirms a generic product with the same photo', () => {
    // No brand and no model name on either side: the titles alone cannot confirm it; the photo can.
    const hash = '0f0f33cc55aa0ff0';
    const ref = extractIdentity({ title: 'Sensörlü Çöp Kovası Plastik 12 Litre Deterjan Hazneli', imageHash: hash });
    const candidate = 'Sensörlü Plastik Çöp Kovası 12 Lt Deterjan Hazneli Kapaklı Banyo Tipi';
    const withPhoto = compareIdentities(ref, extractIdentity({ title: candidate, imageHash: hash }));
    const withoutPhoto = compareIdentities(ref, extractIdentity({ title: candidate }));
    expect(withPhoto.score).toBe(100);
    expect(withoutPhoto.relation).toBe('unconfirmed');
    expect(withoutPhoto.band).toBe('near');
  });

  it('reads the color from the photo when the title has none', () => {
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const blue = compareIdentities(ref, extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'blue' }));
    const orange = compareIdentities(ref, extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'orange' }));
    expect(blue.band).toBe('near');
    expect(orange.band).toBe('same');
  });

  it('trusts a comparison site that lists the offer on the same product page', () => {
    const ref = extractIdentity({ title: 'IKEA MORUM yolluk, bej, 80x250 cm' });
    const r = compareIdentities(ref, extractIdentity({ title: 'Morum Halı Yolluk 80x250', groupConfirmed: 'Akakçe' }));
    expect(r.sameProduct).toBe(true);
    expect(r.reasons.some((x) => x.code === 'group')).toBe(true);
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
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const ranked = rankOffers(
      scoreOffers(ref, [
        offer('a', 'iPhone 17 Pro Max 256 GB Kozmik Turuncu', 105999),
        offer('b', 'Apple iPhone 17 Pro 256GB Kozmik Turuncu', 99999, 50),
        offer('c', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 98499),
        offer('d', 'iPhone 17 Pro 256 GB Gümüş', 97000),
      ]),
    );
    expect(ranked.map((s) => s.offer.id)).toEqual(['c', 'b', 'd', 'a']);
    expect(ranked[1]?.netPrice).toBe(100049);
  });

  it('flags a same-product offer far below the others', () => {
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const scored = scoreOffers(ref, [
      offer('a', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 98499),
      offer('b', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 99999),
      offer('c', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 101000),
      offer('d', 'iPhone 17 Pro 256 GB Kozmik Turuncu', 39999),
    ]);
    expect(scored.find((s) => s.offer.id === 'd')?.suspicious).toBe(true);
    expect(rankOffers(scored)[3]?.offer.id).toBe('d');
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
    const offers = [offer('Philips Airfryer XXL HD9650/90 Siyah', 7000), offer('Philips Airfryer XXL HD9870/20', 9000)];
    const feedback = [
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[0]!.title), verdict: 'different' as const },
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[1]!.title), verdict: 'same' as const },
    ];
    const [a, b] = scoreOffers(ref, offers, { feedback });
    expect(a?.match.sameProduct).toBe(false);
    expect(a?.match.reasons[0]?.code).toBe('feedback');
    expect(b?.match.band).toBe('same');
  });

  it('does not penalize a difference the owner accepts', () => {
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const cand = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Gümüş' });
    expect(compareIdentities(ref, cand).band).toBe('near');
    expect(compareIdentities(ref, cand, { ignoreColor: true }).band).toBe('same');
  });

  it('uses the price of a membership the owner has', () => {
    const o = { ...offer('X', 1000), memberPrice: 900, memberProgram: 'Trendyol Plus', shipping: 30 };
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o], { memberships: ['Trendyol Plus'] })[0]?.netPrice).toBe(930);
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o])[0]?.netPrice).toBe(1030);
  });
});
