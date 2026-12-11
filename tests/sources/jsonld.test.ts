import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { brandName, hasType, imageOf, jsonLdObjects, productFromJsonLd, str } from '../../src/sources/jsonld.ts';

const doc = (html: string): Document => parseHTML(html).document as unknown as Document;
const product = (extra: Record<string, unknown>) => productFromJsonLd({ '@type': 'Product', name: 'Krups KM480D10', ...extra });

describe('JSON-LD text', () => {
  it('decodes the entities a site leaves in it and keeps what it cannot read', () => {
    expect(str('Y&#x131;ld&#X131;z &#305; &AMP; &foo; &#x41;&#67;')).toBe('Yıldız ı & &foo; AC');
    expect(str(`&#${'9'.repeat(400)};`)).toBe(`&#${'9'.repeat(400)};`);
    expect(str('  ')).toBeNull();
    expect(str(12)).toBe('12');
    expect(str(Infinity)).toBeNull();
  });

  it('gathers objects from lists and graphs, and skips broken scripts and bare values', () => {
    const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;
    const found = jsonLdObjects(
      doc(ld('{"@graph":[{"@type":"Product"},"text",null]}') + ld('[{"a":1},3]') + ld('"just text"') + ld('') + ld('{broken')),
    );
    expect(found).toEqual([{ '@graph': [{ '@type': 'Product' }, 'text', null] }, { '@type': 'Product' }, { a: 1 }]);
  });

  it('knows a type given as a list, and a brand or picture given as one', () => {
    expect(hasType({ '@type': ['Thing', 'Product'] }, 'Product')).toBe(true);
    expect(hasType({ '@type': ['Thing'] }, 'Product')).toBe(false);
    expect(brandName([{ name: 'Krups' }])).toBe('Krups');
    expect(brandName([])).toBeNull();
    expect(imageOf([{ url: 'https://a.example/1.jpg' }])).toBe('https://a.example/1.jpg');
  });
});

describe('a Product in JSON-LD', () => {
  it('takes the lowest lira price of a list of offers, and none when none names one', () => {
    expect(product({ offers: [{ price: '300' }, { price: '250' }, { priceCurrency: 'USD', price: '5' }, {}] })?.price).toBe(250);
    expect(product({ offers: [{ priceCurrency: 'USD', price: '5' }, 'x'] })?.price).toBeNull();
    expect(product({ offers: 'x' })?.price).toBeNull();
  });

  it('reads the stock and the condition of the first offer', () => {
    const first = (offer: Record<string, unknown>) => product({ offers: [offer, { availability: 'InStock', itemCondition: 'NewCondition' }] });
    expect(first({ availability: 'https://schema.org/OutOfStock' })?.inStock).toBe(false);
    expect(first({ availability: 'https://schema.org/PreOrder' })?.inStock).toBe(true);
    expect(first({ availability: 'https://schema.org/BackOrder' })?.inStock).toBeNull();
    expect(first({})?.inStock).toBeNull();
    const condition = (itemCondition: string) => first({ itemCondition })?.listing.condition;
    expect(condition('https://schema.org/RefurbishedCondition')).toBe('refurbished');
    expect(condition('https://schema.org/UsedCondition')).toBe('used');
    expect(condition('https://schema.org/DamagedCondition')).toBe('display');
    expect(condition('https://schema.org/NewCondition')).toBeUndefined();
    expect(first({})?.listing.condition).toBeUndefined();
  });

  it('names a group by its shown variant, or by the only one, and by none that cannot be told', () => {
    const variant = (extra: Record<string, unknown>) => ({ '@type': 'Product', ...extra });
    const group = (g: Record<string, unknown>) => productFromJsonLd({ '@type': 'ProductGroup', ...g });
    // The group's url names the variant by its path, however the variant writes its own; a url that is no url names none.
    expect(group({ name: 'Kupa', url: 'https://s.example/kupa?x=1', hasVariant: [variant({ name: 'B', color: 'Mavi' }), variant({ name: 'A', url: '/kupa#r', color: 'Siyah' })] })?.listing.color).toBe('Siyah');
    expect(group({ name: 'Kupa', hasVariant: [variant({ sku: 's1', color: 'Siyah' }), variant({ sku: 's2', color: 'Mavi' })], sku: 's2' })?.listing.color).toBe('Mavi');
    expect(group({ name: 'Kupa', url: 'https://[bad', hasVariant: [variant({ url: 'https://[bad', color: 'Mavi' }), variant({ color: 'Siyah' })] })?.listing.color).toBeNull();
    expect(group({ hasVariant: [variant({ name: 'Kupa Mavi', color: 'Mavi' }), variant({ name: 'Kupa Siyah' })] })).toMatchObject({ listing: { title: 'Kupa Mavi' } });
    expect(group({ hasVariant: [] })).toBeNull();
    expect(group({ name: 'Kupa', hasVariant: [variant({ color: 'Mavi' }), variant({ color: 'Siyah' })] })?.listing.color).toBeNull();
  });
});
