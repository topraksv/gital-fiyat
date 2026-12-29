import { describe, expect, it } from 'vitest';
import { fold, normalizeText, tokenize, trLower } from '../../src/domain/text/normalize.ts';
import { decimal, findTrPrices, parseTrPrice } from '../../src/domain/price/parse.ts';
import { withinOneEdit } from '../../src/domain/text/similarity.ts';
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
    // A short hyphenated code stays one word; a name glued to its number does not.
    expect(normalizeText('POWERTEC TR-575 Tıraş Makinesi')).toBe('powertec tr575 tiras makinesi');
    expect(normalizeText('JBL Go5')).toBe('jbl go 5');
    expect(normalizeText('Deterjan 500ml+ Yumuşatıcı')).toBe('deterjan 500ml yumusatici');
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
    ['5.000', 5000],
    ['131.899,00 TL', 131899],
    ['12,50 TL', 12.5],
    ['1,299', 1299],
    ['49.90', 49.9],
    ['1,299.90', 1299.9],
    [1299.9, 1299.9],
  ])('parses %s', (input, expected) => {
    expect(parseTrPrice(input)).toBe(expected);
  });

  it('rejects non-prices', () => {
    expect(parseTrPrice('Ücretsiz')).toBeNull();
    expect(parseTrPrice(0)).toBeNull();
    expect(parseTrPrice('0,00 TL')).toBeNull();
  });

  it('writes every decimal with a comma', () => {
    expect(decimal('60.5x85.5')).toBe('60,5x85,5');
  });

  it('finds all amounts in a text', () => {
    expect(findTrPrices('Eski 120.000 TL yeni 98.499,00 TL')).toEqual([120000, 98499]);
    expect(findTrPrices('Kargo 0 TL, ürün ₺99,90')).toEqual([99.9]);
  });
});

describe('identifiers and descriptors', () => {
  it('treats product names as identifiers and common words as descriptors', () => {
    for (const id of ['morum', 'soundcore', 'billy', 'iphone', 'kallax', 's25', '17']) expect(isDescriptor(id), id).toBe(false);
    for (const d of ['ic', 'dis', 'mekan', 'dikdortgen', 'dokuma', 'katlanabilir', 'kaymaz', 'pamuklu', 'kablosuz']) {
      expect(isDescriptor(d), d).toBe(true);
    }
  });

  it('takes a one-letter typo for the same word', () => {
    expect(withinOneEdit('soundcore', 'soundcor')).toBe(true);
    expect(withinOneEdit('morum', 'lohals')).toBe(false);
    expect(withinOneEdit('morum', 'morum')).toBe(true);
  });
});
