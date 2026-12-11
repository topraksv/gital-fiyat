import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import {
  absoluteUrl,
  astroIslandProps,
  balancedJson,
  cardsFromLinks,
  embeddedJson,
  jsonLdCards,
  productLikeObjects,
} from '../../src/sources/parse-utils.ts';

const doc = (html: string): Document => parseHTML(`<html><body>${html}</body></html>`).document as unknown as Document;
const BASE = 'https://shop.example/arama';

describe('absoluteUrl', () => {
  it('makes a link whole, and gives none for an empty link or an unusable base', () => {
    expect(absoluteUrl('/p/1', BASE)).toBe('https://shop.example/p/1');
    expect(absoluteUrl('', BASE)).toBeNull();
    expect(absoluteUrl(undefined, BASE)).toBeNull();
    expect(absoluteUrl('/p/1', 'not a base')).toBeNull();
  });
});

describe('Astro islands', () => {
  const island = (attrs: string) => `<astro-island ${attrs}></astro-island>`;
  const props = (json: string) => `props='${json}'`;

  it('decodes [type, value] pairs of the first island of the component that has props', () => {
    const html =
      island(`component-url="/Other.js" ${props('{"x":[0,1]}')}`) +
      island(props('{"x":[0,2]}')) +
      island('component-url="/SearchWrapper.js"') +
      island(`component-url="/SearchWrapper.js" ${props('{"a":[0,{"b":[1,[[0,1],[0,2]]]}],"s":"plain","n":[2,7],"t":[1,"x"],"z":[0,5]}')}`);
    expect(astroIslandProps(doc(html), 'SearchWrapper')).toEqual({ a: { b: [1, 2] }, s: 'plain', n: 7, t: 'x', z: 5 });
  });

  it('gives none for a missing island, broken props, or props that are not an object', () => {
    expect(astroIslandProps(doc(island(`component-url="/Other.js" ${props('{}')}`)), 'SearchWrapper')).toBeNull();
    expect(astroIslandProps(doc(island(`component-url="/SearchWrapper.js" ${props('{broken')}`)), 'SearchWrapper')).toBeNull();
    expect(astroIslandProps(doc(island(`component-url="/SearchWrapper.js" ${props('[1,[]]')}`)), 'SearchWrapper')).toBeNull();
  });
});

describe('product cards from JSON-LD', () => {
  const ld = (node: unknown) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`;
  const item = (n: number, extra: Record<string, unknown> = {}) => ({ '@type': 'Product', name: `Krups KM480D1${n}`, url: `/p/${n}`, offers: { price: '100' }, ...extra });

  it('reads the products of a list, wrapped in ListItems or bare, and skips what is not a product', () => {
    const list = { '@type': 'ItemList', itemListElement: [{ item: item(1, { brand: 'Krups', image: '/i.jpg', mpn: 'M1' }) }, item(2), 'text', { item: { name: 'no offers' } }, { name: 'priced', offers: { price: '5' }, url: '/p/3' }, item(4, { url: null })] };
    expect(jsonLdCards(doc(ld(list)), BASE)).toEqual([
      { title: 'Krups KM480D11', url: 'https://shop.example/p/1', price: 100, brand: 'Krups', image: '/i.jpg', code: 'M1' },
      { title: 'Krups KM480D12', url: 'https://shop.example/p/2', price: 100, brand: null, image: null, code: null },
      { title: 'priced', url: 'https://shop.example/p/3', price: 5, brand: null, image: null, code: null },
    ]);
  });

  it('takes several Products on a page as a list, and one alone as no list', () => {
    expect(jsonLdCards(doc(ld(item(1)) + ld(item(2))), BASE).map((c) => c.url)).toEqual(['https://shop.example/p/1', 'https://shop.example/p/2']);
    expect(jsonLdCards(doc(ld(item(1))), BASE)).toEqual([]);
  });
});

describe('JSON embedded in scripts', () => {
  const script = (attrs: string, body: string) => `<script ${attrs}>${body}</script>`;
  const pad = ' '.repeat(50);

  it('reads application/json, __NEXT_DATA__ and assigned state, and skips the rest', () => {
    const html =
      script('type="application/ld+json"', `{"ld":1}${pad}`) +
      script('type="application/json"', '{"short":1}') +
      script('type="application/json"', `{"json":1}${pad}`) +
      script('type="application/json"', `{broken${pad}`) +
      script('id="__NEXT_DATA__"', `{"next":1}${pad}`) +
      script('', `window.__STATE__ = {"state":[1,"}"]}; var x = 1; __OTHER__ = 5; __JS__ = {a: 1}; __LIST__ = ["a\\"]"];${pad}`);
    expect(embeddedJson(doc(html))).toEqual([{ json: 1 }, { next: 1 }, { state: [1, '}'] }, ['a"]']]);
  });

  it('cuts a balanced value only where it closes', () => {
    expect(balancedJson('x = {"a":{"b":1}} tail', 4)).toBe('{"a":{"b":1}}');
    expect(balancedJson('x = 5', 4)).toBeNull();
    expect(balancedJson('x = {"a":[1', 4)).toBeNull();
  });
});

describe('products anywhere in a JSON tree', () => {
  const p = (n: number, extra: Record<string, unknown> = {}) => ({ name: `Krups KM480D1${n}`, price: 100 + n, url: `/p/${n}`, ...extra });

  it('keeps what has a title, a lira price and a link, once per link', () => {
    const tree = {
      data: [
        p(1, { brand: { name: 'Krups' }, image: { url: '/i.jpg' } }),
        p(1),
        { title: 'Second title', salePrice: '1.299,90 TL', link: '/p/2', imageUrl: '/j.jpg' },
        { productName: 'Third name', sellingPrice: { current: 0, amount: 55 }, href: '/p/3' },
        { name: 'Four', price: 9, url: '/p/4' },
        { name: 'Fifth product', price: 0, url: '/p/5' },
        { name: 'Sixth product', price: { x: 1 }, url: '/p/6' },
        { name: 'Seventh product', price: 9, productUrl: 'http://' },
        { name: 'Eighth product', price: 9 },
        7,
        { nested: { deeper: { productName: 'Ninth product', price: 12, productUrl: '/p/9' } } },
      ],
    };
    expect(productLikeObjects(tree, BASE)).toEqual([
      { title: 'Krups KM480D11', url: 'https://shop.example/p/1', price: 101, brand: 'Krups', image: '/i.jpg' },
      { title: 'Second title', url: 'https://shop.example/p/2', price: 1299.9, brand: null, image: '/j.jpg' },
      { title: 'Third name', url: 'https://shop.example/p/3', price: 55, brand: null, image: null },
      { title: 'Ninth product', url: 'https://shop.example/p/9', price: 12, brand: null, image: null },
    ]);
  });

  it('keeps to the links a pattern allows, stops at a limit, and goes no deeper than 14 levels', () => {
    const tree = [p(1), p(2, { url: '/other/2' }), p(3)];
    expect(productLikeObjects(tree, BASE, /^\/p\//).map((c) => c.price)).toEqual([101, 103]);
    expect(productLikeObjects(tree, BASE, undefined, 2).map((c) => c.price)).toEqual([101, 102]);
    const deep = (levels: number) => Array.from({ length: levels }).reduce<unknown>((inner) => ({ inner }), p(1));
    expect(productLikeObjects(deep(14), BASE)).toHaveLength(1);
    expect(productLikeObjects(deep(15), BASE)).toHaveLength(0);
  });
});

describe('product cards from links', () => {
  const options = { linkPattern: /^\/p\// };
  const card = (inner: string) => `<li>${inner}</li>`;

  it('groups the links of one product, climbs to its card and reads title, price and picture', () => {
    const html =
      '<ul>' +
      card('<a href="/p/1?utm=a"><img src="/a.jpg" alt="Krups KM480D10 Kahve"></a><a href="/p/1#r">Ayrıntı</a><del>2.000 TL</del><span>1.500,50 TL</span><span class="taksit">3 x 500 TL</span>') +
      card('<a href="/p/2" title="Philips HD9650 Airfryer"><img data-src="/b.jpg"></a><s>999 TL</s><b>SEPETTE 800 TL</b> 900 TL') +
      card('<a href="/p/3">Kısa</a><h3 class="x">Braun MQ9 Blender</h3><img data-original="/c.jpg" alt="x"> 400 TL <i class="member">350 TL</i><i class="brand">Braun</i>') +
      card('<a href="/p/4">Siemens EQ6 Kahve Makinesi</a><img> <em class="brand">Siemens</em> 70 TL 100 TL 20 TL') +
      '</ul>';
    const cards = cardsFromLinks(doc(html), BASE, {
      ...options,
      basketPrice: /SEPETTE\s*([\d.,]+)/,
      memberSelectors: ['.member'],
      brandSelectors: ['.brand'],
      titleSelectors: ['h3'],
      noiseSelectors: ['.x'],
      sponsoredHref: /\/p\/2$/,
      sponsoredText: /Siemens/,
    });
    expect(cards).toEqual([
      { title: 'Krups KM480D10 Kahve', url: 'https://shop.example/p/1?utm=a', price: 1500.5, memberPrice: null, image: 'https://shop.example/a.jpg', sponsored: false },
      { title: 'Philips HD9650 Airfryer', url: 'https://shop.example/p/2', price: 800, memberPrice: null, image: 'https://shop.example/b.jpg', sponsored: true },
      { title: 'Braun MQ9 Blender', url: 'https://shop.example/p/3', price: 400, memberPrice: 350, image: 'https://shop.example/c.jpg', sponsored: false },
      { title: 'Siemens EQ6 Kahve Makinesi', url: 'https://shop.example/p/4', price: 70, memberPrice: null, image: null, sponsored: true },
    ]);
  });

  it('takes the first price selector that holds a price, and puts a brand before a title that lacks it', () => {
    const html = '<ul>' + card('<a href="/p/1">Krups KM480D10 Kahve</a><i class="brand">krups</i><i class="old">100 TL</i><i class="now">80 TL</i>') + card('<a href="/p/2">Krups KM480D11 Kahve</a><i class="brand"></i>') + card('<a href="/p/3">HD9650 Airfryer</a><i class="brand">Philips</i>') + '</ul>';
    expect(cardsFromLinks(doc(html), BASE, { ...options, priceSelectors: ['.none', '.now'], brandSelectors: ['.brand'] }).map((c) => [c.title, c.price])).toEqual([
      ['Krups KM480D10 Kahve', 80],
      ['Krups KM480D11 Kahve', null],
      ['Philips HD9650 Airfryer', null],
    ]);
  });

  it('skips a link with no title or no usable address, and a link another card does not share', () => {
    const html = '<ul>' + card('<a>x</a><a href="/p/1">99 TL</a>') + card('<a href="/p/2">Philips HD9650 Airfryer</a>') + card('<a href="/q/3">Krups KM480D10 Kahve</a>') + '</ul>';
    expect(cardsFromLinks(doc(html), BASE, options).map((c) => c.title)).toEqual(['Philips HD9650 Airfryer']);
    expect(cardsFromLinks(doc(html), 'not a base', options)).toEqual([]);
  });
});
