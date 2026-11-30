import { describe, expect, it } from 'vitest';
import { decide, extractIdentity, feedbackKey, rankOffers, scoreOffers } from '../../src/domain/index.ts';
import type { Offer } from '../../src/domain/index.ts';
import { GOLDEN } from '../fixtures/golden.ts';

describe('golden set', () => {
  for (const group of GOLDEN) {
    describe(group.reference.title, () => {
      const ref = extractIdentity(group.reference);
      for (const c of group.cases) {
        it(`${c.name} → ${c.band}`, () => {
          const r = decide(ref, extractIdentity(c.candidate));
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
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const blue = decide(ref, extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'blue' }));
    const orange = decide(ref, extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB', imageColor: 'orange' }));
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

  it('hides a same-product offer far below the others', () => {
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const scored = scoreOffers(ref, [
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
    const offers = [offer('Philips Airfryer XXL HD9650/90 Siyah', 7000), offer('Philips Airfryer XXL HD9870/20', 9000)];
    const feedback = [
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[0]!.title), verdict: 'different' as const },
      { ref: feedbackKey(ref.title), cand: feedbackKey(offers[1]!.title), verdict: 'same' as const },
    ];
    const [a, b] = scoreOffers(ref, offers, { feedback });
    expect(a?.match.sameProduct).toBe(false);
    expect(a?.match.band).toBe('similar');
    expect(a?.match.reasons[0]?.code).toBe('feedback');
    expect(b?.match.band).toBe('same');
  });

  it('does not penalize a difference the owner accepts', () => {
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Kozmik Turuncu' });
    const cand = extractIdentity({ title: 'Apple iPhone 17 Pro 256 GB Gümüş' });
    expect(decide(ref, cand).band).toBe('near');
    expect(decide(ref, cand, { ignoreColor: true }).band).toBe('same');
  });

  it('uses the price of a membership the owner has', () => {
    const o = { ...offer('X', 1000), memberPrice: 900, memberProgram: 'Trendyol Plus', shipping: 30 };
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o], { memberships: ['Trendyol Plus'] })[0]?.netPrice).toBe(930);
    expect(scoreOffers(extractIdentity({ title: 'X' }), [o])[0]?.netPrice).toBe(1030);
  });
});
