import { describe, expect, it } from 'vitest';
import { fold, normalizeText, tokenize, trLower } from '../../src/domain/text/normalize.ts';
import { findTrPrices, parseTrPrice } from '../../src/domain/price/parse.ts';
import { keySimilarity, withinOneEdit } from '../../src/domain/text/similarity.ts';
import { isDescriptor } from '../../src/domain/dictionaries/descriptors.ts';

describe('Turkish text', () => {
  it('lower-cases dotted and dotless I correctly', () => {
    expect(trLower('IŞIK İPHONE')).toBe('ışık iphone');
    expect(fold('Apple İphone Gümüş Şarj Çantası')).toBe('apple iphone gumus sarj cantasi');
  });

  it('glues numbers to units', () => {
    expect(normalizeText('256 GB')).toBe('256gb');
    expect(normalizeText('1 TB')).toBe('1tb');
    expect(normalizeText('6,3 inç ekran')).toBe('6.3inc ekran');
    expect(normalizeText('55" TV')).toBe('55inc tv');
    expect(normalizeText('80 x 28 x 202 cm')).toBe('80x28x202cm');
    expect(normalizeText('1,5 Litre')).toBe('1.5lt');
    expect(normalizeText('Galaxy S25+ 256GB')).toBe('galaxy s25 plus 256gb');
  });

  it('tokenizes model codes and splits plain hyphenated words', () => {
    expect(tokenize(normalizeText('Wi-Fi WH-1000XM5 MG8H4TU/A'))).toEqual(['wi', 'fi', 'wh-1000xm5', 'mg8h4tu/a']);
    expect(tokenize(normalizeText("Air Force 1 '07"))).toEqual(['air', 'force', '1', '07']);
  });
});

describe('prices', () => {
  it.each([
    ['98.499,00 TL', 98499],
    ['₺1.299,90', 1299.9],
    ['105999', 105999],
    ['131.899,00 TL', 131899],
    ['12,50 TL', 12.5],
    ['1,299', 1299],
    ['49.90', 49.9],
  ])('parses %s', (input, expected) => {
    expect(parseTrPrice(input)).toBe(expected);
  });

  it('rejects non-prices', () => {
    expect(parseTrPrice('Ücretsiz')).toBeNull();
    expect(parseTrPrice(0)).toBeNull();
  });

  it('finds all amounts in a text', () => {
    expect(findTrPrices('Eski 120.000 TL yeni 98.499,00 TL')).toEqual([120000, 98499]);
  });
});

describe('identifiers and descriptors', () => {
  it('treats product names as identifiers and common words as descriptors', () => {
    for (const id of ['morum', 'soundcore', 'billy', 'iphone', 'kallax', 's25', '17']) expect(isDescriptor(id), id).toBe(false);
    for (const d of ['ic', 'dis', 'mekan', 'dikdortgen', 'dokuma', 'katlanabilir', 'kaymaz', 'pamuklu', 'kablosuz']) {
      expect(isDescriptor(d), d).toBe(true);
    }
  });

  it('scores identifying words, tolerating one-letter typos', () => {
    expect(keySimilarity(['morum'], ['morum'])?.f1).toBe(1);
    expect(keySimilarity(['iphone', '17', 'pro'], ['iphone', '17', 'pro', 'max'])?.recall).toBe(1);
    expect(keySimilarity(['airfryer', 'xxl'], ['airfyer', 'xxl'])?.f1).toBe(1);
    expect(keySimilarity([], ['morum'])).toBeNull();
    expect(withinOneEdit('soundcore', 'soundcor')).toBe(true);
    expect(withinOneEdit('morum', 'lohals')).toBe(false);
  });
});
