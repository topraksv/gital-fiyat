import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import { extractIdentity, hostOf, rankOffers, scoreOffers, SOURCE_INFO } from '../../src/domain/index.ts';
import { akakce } from '../../src/sources/akakce.ts';
import { amazon } from '../../src/sources/amazon.ts';
import { mediamarkt, sourceById, vatan } from '../../src/sources/registry.ts';
import { trendyol } from '../../src/sources/trendyol.ts';
import { readProductFromDocument } from '../../src/sources/product-reader.ts';
import { readPage } from '../../src/sources/page.ts';
import { page } from '../fixtures/page.ts';

const akakceSearch = page('akakce-search');
const akakceProduct = page('akakce-product');
const amazonSearch = page('amazon-search');
const amazonProduct = page('amazon-product');
const mediamarktSearch = page('mediamarkt-search');
const vatanSearch = page('vatan-search');
const vatanProduct = page('vatan-product');
const pazaramaProduct = page('pazarama-product');
const amazonPhone = page('amazon-product-phone');
const mediamarktProduct = page('mediamarkt-product');
const teknosaProduct = page('teknosa-product');

// Fixtures were captured on 2026-11-23 with a plain request ("iphone 17 pro 256" searches).
const doc = (html: string): Document => parseHTML(html).document as unknown as Document;

describe('Akakçe', () => {
  it('reads search results from the Astro island', () => {
    const r = akakce.parseSearch(doc(akakceSearch), 'https://www.akakce.com/arama/?q=iphone+17+pro+256');
    expect(r.method).toBe('astro');
    expect(r.offers).toHaveLength(8);
    expect(r.offers[0]).toMatchObject({ title: 'iPhone 17 Pro Max 256 GB', price: 105999, sellerCount: 149 });
    expect(r.offers[0]?.listing).toMatchObject({ brand: 'Apple', category: 'cep telefonu' });
    expect(r.offers[1]?.listing.color).toBe('Mavi');
    expect(r.offers[0]?.url).toMatch(/^https:\/\/www\.akakce\.com\/cep-telefonu\/en-ucuz-iphone-17-pro-max/);
  });

  it('reads one offer per seller from a product page, member prices apart', () => {
    const r = akakce.parseProductPage!(doc(akakceProduct), 'https://www.akakce.com/cep-telefonu/x.html');
    expect(r.offers).toHaveLength(16);
    const first = r.offers[0]!;
    expect(first).toMatchObject({ price: 105999, shipping: 0, seller: 'Trendyol · MASTERFONE' });
    expect(first.url).toMatch(/^https:\/\/www\.akakce\.com\/r\/\?pr=370526315&vd=11707&pg=/);
    const plus = r.offers.find((o) => o.seller?.startsWith('Trendyol Plus'));
    expect(plus).toMatchObject({ price: null, memberPrice: 105999, memberProgram: 'Trendyol Plus' });
  });

  it('separates official and importer warranty offers for the same phone', () => {
    const offers = akakce.parseProductPage!(doc(akakceProduct), 'https://www.akakce.com/x.html').offers;
    const ref = extractIdentity({ title: 'Apple iPhone 17 Pro Max 256 GB Kozmik Turuncu (Apple Türkiye Garantili)' });
    const ranked = rankOffers(scoreOffers(ref, offers));
    const same = ranked.filter((s) => s.match.band === 'same');
    expect(same.length).toBeGreaterThan(0);
    for (const s of same) expect(s.identity.warranty).not.toBe('importer');
    expect(ranked.some((s) => s.identity.warranty === 'importer' && s.match.band === 'near')).toBe(true);
  });
});

describe('Amazon', () => {
  it('reads results, prices and sponsored flags', () => {
    const r = amazon.parseSearch(doc(amazonSearch), 'https://www.amazon.com.tr/s?k=x');
    expect(r.offers.length).toBeGreaterThanOrEqual(50);
    const first = r.offers[0]!;
    expect(first.listing.sponsored).toBe(true);
    expect(first.price).toBe(131899);
    expect(first.url).toMatch(/^https:\/\/www\.amazon\.com\.tr\/dp\/[A-Z0-9]{10}$/);
  });

  it('hides accessories from the same-product list', () => {
    const offers = amazon.parseSearch(doc(amazonSearch), 'https://www.amazon.com.tr/s?k=x').offers;
    const ref = extractIdentity({ title: 'iphone 17 pro 256' });
    const scored = scoreOffers(ref, offers);
    const same = scored.filter((s) => s.match.band === 'same');
    expect(same.length).toBeGreaterThan(0);
    for (const s of same) expect(s.identity.isAccessory).toBe(false);
    expect(scored.filter((s) => s.identity.isAccessory).length).toBeGreaterThan(20);
  });

  it('reads an Amazon product page', () => {
    const p = readProductFromDocument(doc(amazonProduct), 'https://www.amazon.com.tr/dp/B0FQFYN66J');
    expect(p?.listing.title).toMatch(/iPhone/);
    expect(p?.price).toBeGreaterThan(1000);
    expect(p?.image).toBe('https://m.media-amazon.com/images/I/716Bo6d914L._AC_SL1500_.jpg');
    expect(p?.name).toBe('Apple iPhone 17 Pro 256 GB');
    expect(p?.listing.brand).toBe('Apple');
    // Only sales copy after ": " goes, and only after a model's number: these are whole names.
    for (const name of ['LEGO Star Wars: Millennium Falcon 75192 Yapım Seti, Koleksiyonluk Model', 'CANON RF 85MM F:2 IS STM MACRO LENS'])
      expect(readProductFromDocument(doc(`<span id="productTitle">${name}</span>`), 'https://www.amazon.com.tr/dp/B0')?.name).toBe(name);
  });
});

describe('MediaMarkt (JSON-LD list)', () => {
  it('reads results', () => {
    const r = mediamarkt.parseSearch(doc(mediamarktSearch), 'https://www.mediamarkt.com.tr/tr/search.html?query=x');
    expect(r.method).toBe('json-ld');
    expect(r.offers[0]).toMatchObject({
      title: 'APPLE iPhone 17 Pro Max 256 GB Akıllı Telefon Derin Mavi MFYP4TU/A',
      price: 118999,
    });
  });
});

describe('Vatan (card markup)', () => {
  it('reads title, price and manufacturer code', () => {
    const r = vatan.parseSearch(doc(vatanSearch), 'https://www.vatanbilgisayar.com/arama/x/');
    expect(r.method).toBe('cards');
    const pro = r.offers.find((o) => o.title === 'iPhone 17 Pro 256 GB Akıllı Telefon Kozmik Turuncu');
    expect(pro).toMatchObject({ price: 105999 });
    expect(pro?.listing.mpn).toBe('MG8H4TU/A');
  });
});

describe('product page reader', () => {
  it('reads JSON-LD product pages', () => {
    for (const [html, url] of [
      [vatanProduct, 'https://www.vatanbilgisayar.com/x.html'],
      [pazaramaProduct, 'https://www.pazarama.com/x-p-1'],
      // Teknosa's Product sits in a single-object @graph; MediaMarkt's ProductGroup in a BuyAction's object.
      [teknosaProduct, 'https://www.teknosa.com/x-p-100000063385'],
      [mediamarktProduct, 'https://www.mediamarkt.com.tr/tr/product/_apple-mxk63zea-magic-mouse-bl-zee-1241195.html'],
    ] as const) {
      const p = readProductFromDocument(doc(html), url);
      expect(p?.listing.title.length).toBeGreaterThan(5);
      expect(p?.price).toBeGreaterThan(0);
    }
  });

  it("takes the colour of the variant the page shows, not the group's first", () => {
    const p = readProductFromDocument(doc(mediamarktProduct), 'https://www.mediamarkt.com.tr/tr/product/_apple-mxk63zea-magic-mouse-bl-zee-1241195.html');
    expect(p?.listing).toMatchObject({ color: 'Siyah', gtin: '0195949656101' });
  });
});

describe('a product page in pieces', () => {
  const ld = (node: unknown) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`;
  const read = (html: string) => readProductFromDocument(doc(`<html><head>${html}</head><body></body></html>`), 'https://shop.example/p');

  it('takes a picture from an ImageObject that lists several', () => {
    const p = read(ld({ '@type': 'Product', name: 'Krups KM480D10', image: { contentUrl: ['https://a.example/1.jpg', 'https://a.example/2.jpg'] }, offers: { price: '6749.00', priceCurrency: 'TRY' } }));
    expect(p).toMatchObject({ image: 'https://a.example/1.jpg', price: 6749 });
  });

  it('keeps no price said in another currency, in JSON-LD or Open Graph', () => {
    expect(read(ld({ '@type': 'Product', name: 'Kupa seti', offers: { price: '30', priceCurrency: 'USD' } }))?.price).toBeNull();
    const og = (currency: string) =>
      read(`<meta property="og:title" content="Kupa seti"><meta property="og:type" content="product"><meta property="product:price:amount" content="249,90"><meta property="product:price:currency" content="${currency}">`)?.price;
    expect(og('TRY')).toBe(249.9);
    expect(og('₺')).toBe(249.9);
    expect(og('EUR')).toBeNull();
    const marked = (currency: string) => read(`<meta property="og:title" content="Kupa seti"><meta property="og:type" content="product"><meta itemprop="priceCurrency" content="${currency}"><meta itemprop="price" content="30">`)?.price;
    expect(marked('TRY')).toBe(30);
    expect(marked('USD')).toBeNull();
    const held = { '@type': 'AggregateOffer', offers: [{ price: '30', priceCurrency: 'USD' }] };
    for (const node of [{ '@type': 'Product', name: 'Kupa seti', offers: held }, { '@type': 'ProductGroup', name: 'Kupa seti', hasVariant: [{ '@type': 'Product', offers: { price: '30', priceCurrency: 'USD' } }] }])
      expect(read(ld(node) + '<meta itemprop="price" content="30">')?.price).toBeNull();
  });

  it("names the product as the page does, not by the shop's title sentence", () => {
    const p = readProductFromDocument(
      doc(`<html><head><meta property="og:type" content="product"><meta property="og:title" content="Kupa seti 6'lı fiyatı ve yorumları - Mağaza"></head><body><h1>Kupa seti 6'lı</h1></body></html>`),
      'https://shop.example/p',
    );
    expect(p?.name).toBe("Kupa seti 6'lı");
    expect(read(`<title>Kupa seti 6'lı Fiyatları ve Modelleri - Mağaza</title><meta property="og:type" content="product"><meta property="og:title" content="Kupa seti 6'lı fiyatı ve yorumları - Mağaza"><meta property="product:price:amount" content="30">`)?.name).toBe("Kupa seti 6'lı");
    expect(readProductFromDocument(doc(pazaramaProduct), 'https://www.pazarama.com/p')?.name).toBe('Apple iPhone 17 Pro Max 256 GB Turuncu Cep Telefonu (Apple Türkiye Garantili)');
    // A colon and a shop word are part of a name: only a result row's title loses what follows them.
    for (const name of ['LEGO Star Wars: Millennium Falcon 75192', 'PlayStation Store 500 TL Cüzdan Kodu'])
      expect(read(ld({ '@type': 'Product', name, offers: { price: '30', priceCurrency: 'TRY' } }))?.name).toBe(name);
  });

  it("makes a relative picture whole, and takes a variant's", () => {
    const group = ld({ '@type': 'ProductGroup', name: 'Kupa seti', hasVariant: [{ '@type': 'Product', image: '/v/1.jpg', offers: { price: '30', priceCurrency: 'TRY' } }] });
    expect(read(group)?.image).toBe('https://shop.example/v/1.jpg');
  });

  it("takes the first picture that is an address, and none when the page names none", () => {
    const product = ld({ '@type': 'Product', name: 'Krups KM480D10', image: 'http://', offers: { price: '6749', priceCurrency: 'TRY' } });
    expect(read(product + '<meta property="og:image" content="/og.jpg">')?.image).toBe('https://shop.example/og.jpg');
    expect(read(product)?.image).toBeNull();
  });

  it('reads a page the Amazon way only when it has Amazon markup, and names the crumbs and a name that is no more than a dash', () => {
    const asProduct = ld({ '@type': 'Product', name: 'Krups KM480D10', offers: { price: '6749', priceCurrency: 'TRY' } });
    expect(readProductFromDocument(doc(`<html><head>${asProduct}</head></html>`), 'https://www.amazon.com.tr/dp/B0')).toMatchObject({ listing: { title: 'Krups KM480D10' }, price: 6749 });
    const amazonPage = (title: string, crumbs = '') => readProductFromDocument(doc(`<span id="productTitle">${title}</span>${crumbs}`), 'https://www.amazon.com.tr/dp/B0');
    expect(amazonPage('Krups KM480D10 Kahve', '<div id="wayfinding-breadcrumbs_feature_div"><a>Mutfak</a><a>Kahve</a></div>')?.listing.category).toBe('Mutfak > Kahve');
    expect(amazonPage('-')).toMatchObject({ name: null, listing: { category: null } });
  });

  it('takes a page for a product by its Open Graph title and price alone, and skips titles too short or too long', () => {
    const body = '<h1>Ab</h1>';
    const p = readProductFromDocument(
      doc(`<html><head><meta property="og:title" content="${'x'.repeat(230)}"><meta property="product:price:amount" content="249,90"><title>Kupa seti 6'lı - Mağaza</title></head><body>${body}</body></html>`),
      'https://shop.example/p',
    );
    expect(p).toMatchObject({ price: 249.9, listing: { title: "Kupa seti 6'lı - Mağaza" } });
    expect(p?.name, "the page's own heading names it, however short").toBe('Ab');
  });

  it("gives the page's own name when it has none of its own to give", () => {
    expect(readProductFromDocument(doc(`<html><head><meta property="og:type" content="product"><meta property="og:title" content="Kupa seti"></head></html>`), 'https://shop.example/p')?.name).toBe('Kupa seti');
  });

  it('reads the breadcrumb from the list as it is written, items inside or beside, and any variant that is no object', () => {
    const crumbs = { '@type': 'BreadcrumbList', itemListElement: [{ item: { name: 'Ev' } }, 'x', {}, { name: 'Halılar' }, { name: 'Yolluk' }] };
    const group = { '@type': 'ProductGroup', name: 'Kupa seti', hasVariant: ['x', { '@type': 'Product', offers: { price: '30', priceCurrency: 'TRY' } }] };
    expect(read(ld(crumbs) + ld(group))?.listing.category).toBe('Ev > Halılar');
  });

  it('reads the manufacturer code and the barcode from the first row that has them, whichever way the table is written', () => {
    const named = '<meta property="og:type" content="product"><meta property="og:title" content="Kupa seti">';
    const body = (html: string) => readProductFromDocument(doc(`<html><head>${named}</head><body>${html}</body></html>`), 'https://shop.example/p')?.listing;
    expect(body('<table><tr><th></th><td>x</td></tr><tr><th>Model Kodu:</th><td>MK-1</td></tr><tr><th>Model No</th><td>MK-2</td></tr><tr><th>Barkod</th><td>abc</td></tr><tr><th>EAN</th><td>8690000 123456</td></tr><tr><th>GTIN</th><td>8690000999999</td></tr></table>')).toMatchObject({ mpn: 'MK-1', gtin: '8690000123456' });
    expect(body('<dl><dt>Barkod</dt><span>x</span><dt>Barkod No</dt><dd>8690000123456</dd></dl><ul><li>Model No: ZZ-9</li><li></li></ul>')).toMatchObject({ mpn: 'ZZ-9', gtin: '8690000123456' });
  });

  it("reads the phone's Amazon page, and no other country's Amazon", () => {
    // As a phone gets it: `#title`, `#main-image` and no `#productTitle` (curl with an iPhone's user agent).
    const page = doc(amazonPhone);
    expect(readProductFromDocument(page, 'https://www.amazon.com.tr/dp/B0FQFYN66J')).toMatchObject({
      name: 'Apple iPhone 17 Pro 256 GB',
      price: 103999,
      image: 'https://m.media-amazon.com/images/I/716Bo6d914L._AC_UF1000,1000_QL80_.jpg',
    });
    expect(readProductFromDocument(page, 'https://www.amazon.de/dp/B0FQFYN66J')).toBeNull();
  });
});

// Pages as the sites write them when something is missing: each piece is a card, a row or a script the readers meet.
const SEARCH = 'https://shop.example/arama?q=x';
const island = (component: string, props: unknown) => `<astro-island component-url="/${component}.js" props='${JSON.stringify(props)}'></astro-island>`;

describe('Akakçe, with what a page leaves out', () => {
  const search = (products: unknown[]) => akakce.parseSearch(doc(island('SearchWrapper', { searchData: { productList: { products } } })), SEARCH);
  const product = (extra: Record<string, unknown>) => ({ name: 'Krups KM480D10', url: '/kahve-makinesi/en-ucuz-krups-km480d10-fiyati,123456.html', ...extra });

  it('reads a product with only what it has, and drops one with no name or address', () => {
    const r = search([
      product({ price: 1299, countOfPrices: 12, mkName: 'Krups', imageUrl: '/i.jpg', colorVariants: ['Siyah'] }),
      product({ price: 0, colorVariants: ['Siyah', 'Beyaz'] }),
      product({ colorVariants: 'Siyah' }),
      product({ url: null }),
      product({ name: null }),
    ]);
    expect(r.method).toBe('astro');
    expect(r.offers.map((o) => [o.price, o.sellerCount, o.listing.brand ?? null, o.listing.color ?? null, o.listing.category])).toEqual([
      [1299, 12, 'Krups', 'Siyah', 'kahve makinesi'],
      [null, null, null, null, 'kahve makinesi'],
      [null, null, null, null, 'kahve makinesi'],
    ]);
    expect(search([product({ url: '/' })]).offers[0]?.listing.category).toBe('');
  });

  it('falls back to the page’s JSON-LD list, then its product links, and says when it found none', () => {
    const ld = { '@type': 'ItemList', itemListElement: [{ '@type': 'Product', name: 'Krups KM480D10', url: '/k/krups,1234567.html', offers: { price: '900' } }] };
    const found = akakce.parseSearch(doc(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`), SEARCH);
    expect([found.method, found.offers.map((o) => o.price)]).toEqual(['json-ld', [900]]);
    const links = akakce.parseSearch(doc('<ul><li><a href="/k/krups-km480d10,1234567.html">Krups KM480D10 Kahve Makinesi</a> 1.299 TL</li></ul>'), SEARCH);
    expect([links.method, links.offers.map((o) => o.price)]).toEqual(['links', [1299]]);
    expect(akakce.parseSearch(doc(island('SearchWrapper', { searchData: [] }) + '<p>boş</p>'), SEARCH)).toEqual({ offers: [], method: 'none' });
  });

  it('reads the sellers of a product page, naming a member row, a default vendor and a redirect', () => {
    const row = (extra: Record<string, unknown>) => ({ pgName: 'Krups KM480D10 Kahve Makinesi', price: 1299, ...extra });
    const read = (props: unknown) => akakce.parseProductPage!(doc(island('PgViewContent', props)), 'https://www.akakce.com/k/krups,1.html');
    const r = read({
      metadata: { mkName: 'Krups' },
      initialPgList: [
        row({ vdName: 'Trendyol Plus', pgNick: 'MASTERFONE', pgCode: 'c1', shipPrice: 0, params: { f: '%2Fr%2F%3Fpr%3D1' }, deliveryText: 'Yarın', lastUpdateTime: '2026-11-23' }),
        row({ pgCode: 'c2', shipPrice: 'ücretsiz', params: 'x' }),
        row({ vdName: 'Vatan', price: 0 }),
        row({ pgName: null }),
      ],
    });
    expect(r.method).toBe('astro');
    expect(r.offers.map((o) => [o.seller, o.price, o.memberPrice, o.memberProgram, o.shipping, o.url, o.id])).toEqual([
      ['Trendyol Plus · MASTERFONE', null, 1299, 'Trendyol Plus', 0, 'https://www.akakce.com/r/?pr=1', 'akakce:pg-c1'],
      ['Mağaza', 1299, null, null, null, 'https://www.akakce.com/k/krups,1.html', 'akakce:pg-c2'],
      ['Vatan', null, null, null, null, 'https://www.akakce.com/k/krups,1.html', 'akakce:pg-https://www.akakce.com/k/krups,1.html'],
    ]);
    expect(r.offers[0]).toMatchObject({ deliveryText: 'Yarın', updatedAt: '2026-11-23', listing: { brand: 'Krups' } });
    expect(read({ initialPgList: [] })).toEqual({ offers: [], method: 'none' });
    expect(akakce.parseProductPage!(doc('<p>boş</p>'), 'https://www.akakce.com/k/krups,1.html')).toEqual({ offers: [], method: 'none' });
  });
});

describe('Amazon, with what a card leaves out', () => {
  it('reads a card by its heading, with or without a picture, and skips one with no title', () => {
    const card = (asin: string, inner: string) => `<div data-component-type="s-search-result" data-asin="${asin}">${inner}</div>`;
    const price = '<span class="a-price"><span class="a-offscreen">1.299,00 TL</span></span>';
    const r = amazon.parseSearch(doc(card('B0AAA', `<h2 aria-label="Krups KM480D10 Kahve Makinesi"></h2>${price}<img class="s-image" src="https://m.example/1.jpg">`) + card('B0BBB', `<h2>Philips HD9650 Airfryer</h2>${price}`) + card('B0CCC', '<span></span>')), SEARCH);
    expect(r.offers.map((o) => [o.title, o.price, o.imageUrl, o.url])).toEqual([
      ['Krups KM480D10 Kahve Makinesi', 1299, 'https://m.example/1.jpg', 'https://www.amazon.com.tr/dp/B0AAA'],
      ['Philips HD9650 Airfryer', 1299, null, 'https://www.amazon.com.tr/dp/B0BBB'],
    ]);
    expect(amazon.parseSearch(doc('<p>boş</p>'), SEARCH)).toEqual({ offers: [], method: 'none' });
  });
});

describe('Trendyol, with what its embedded data leaves out', () => {
  const props = (value: unknown) => `<script>window["__single-search-result__PROPS"]=${JSON.stringify(value)};</script>`;
  const item = (extra: Record<string, unknown>) => ({ name: 'Geseus Çöp Kovası 12 Litre', url: '/geseus/cop-kovasi-p-1', ...extra });

  it('reads brand, price, member price, advert and badges of each product, whatever of them is missing', () => {
    const r = trendyol.parseSearch(
      doc(
        '<script>var x = 1;</script><script>/* __single-search-result__PROPS */</script>' +
          props({
            deep: { products: [
              item({
                price: { current: 100, discountedPrice: 90 },
                brand: 'Geseus',
                images: ['/a.jpg'],
                advert: { advertId: 5 },
                priceLabels: [{ value: '1' }, { name: 'Trendyol Plus', value: '80' }],
                tagDetails: [{ displayName: 'Son 10 Günün En Düşük Fiyatı' }, { displayName: 'Kargo' }, {}],
                hasOfficialSellerBadge: true,
                freeCargo: true,
              }),
              item({ price: { discountedPrice: 70 }, cleanUrlFragments: { brandName: 'Acme' }, images: [3], cardType: 'ADVERT', priceLabels: [{ name: 'Plus', value: 'abc' }] }),
              item({ price: 5, priceLabels: [{ name: 'Plus', value: '200' }] }),
              item({ price: { current: 9 }, priceLabels: [{ name: 'Kargo', value: '1' }] }),
              item({ price: { current: 8 } }),
              item({ url: null }),
            ] },
          }),
      ),
      SEARCH,
    );
    expect(r.method).toBe('embedded-json');
    expect(r.offers.map((o) => [o.title, o.price, o.memberPrice, o.memberProgram, o.shipping, o.imageUrl, o.listing.sponsored, o.tags ?? []])).toEqual([
      ['Geseus Çöp Kovası 12 Litre', 100, 80, 'Trendyol Plus', 0, 'https://cdn.dsmcdn.com/a.jpg', true, ['Son 10 Günün En Düşük Fiyatı', 'Resmi satıcı']],
      ['Acme Geseus Çöp Kovası 12 Litre', 70, null, null, null, null, true, []],
      ['Geseus Çöp Kovası 12 Litre', null, 200, 'Trendyol Plus', null, null, false, []],
      ['Geseus Çöp Kovası 12 Litre', 9, null, null, null, null, false, []],
      ['Geseus Çöp Kovası 12 Litre', 8, null, null, null, null, false, []],
    ]);
  });

  it('turns to the card markup when the data has no products, cannot be read, or is cut short', () => {
    const cards = '<ul><li><a href="/geseus/cop-kovasi-p-1" title="Geseus Çöp Kovası 12 Litre">x</a> 1.469,90 TL</li></ul>';
    for (const data of [props({ products: [{ title: 'x' }] }), props({ products: [{ name: ' ', url: '/x-p-1' }] }), props({}), '<script>window["__single-search-result__PROPS"]={"products": [broken]};</script>', '<script>window["__single-search-result__PROPS"]={"products": [</script>', '<script>__single-search-result__PROPS</script>']) {
      const r = trendyol.parseSearch(doc(data + cards), SEARCH);
      expect([r.method, r.offers.map((o) => o.price)]).toEqual(['links', [1469.9]]);
    }
    const deep = Array.from({ length: 10 }).reduce<unknown>((inner) => ({ inner }), { products: [item({ price: { current: 1 } })] });
    expect(trendyol.parseSearch(doc(props(deep) + cards), SEARCH).method).toBe('links');
  });
});

describe('the generic readers, step by step', () => {
  const gratis = sourceById('gratis')!;
  const flo = sourceById('flo')!;
  const lcw = sourceById('lcw')!;

  it('reads known card markup first, and leaves out a card with no address or title', () => {
    const card = (inner: string) => `<div class="product product-list">${inner}</div>`;
    const html =
      card('<a href="/urun/nike-air-max-123456"></a><span class="product__name-brand">Nike</span><span class="product__name-description">Air Max 90</span><span class="product-pricing-one__price">3.499,90 TL</span>') +
      card('<a href="/urun/air-max-123457"></a><span class="product__name-description">Air Max 95</span><span class="product-pricing-one__price">fiyat yok</span>') +
      card('<a href="/urun/air-max-123458"></a><span class="product__name-description">Air Max 97</span><span class="product-pricing-one__price">0 TL</span>') +
      card('<span class="product__name-description">Air Max 98</span>') +
      card('<a href="/urun/air-max-123459"></a>');
    const r = flo.parseSearch(doc(html), 'https://www.flo.com.tr/arama?q=x');
    expect(r.method).toBe('cards');
    expect(r.offers.map((o) => [o.title, o.price, o.listing.brand])).toEqual([['Air Max 90', 3499.9, 'Nike'], ['Air Max 95', null, null], ['Air Max 97', null, null]]);
    expect(flo.parseSearch(doc('<p>boş</p>'), 'https://www.flo.com.tr/arama?q=x')).toEqual({ offers: [], method: 'none' });
    const vatanCard = '<div class="product-list--list-page"><a class="product-list-link" href="/x-1.html"></a><span class="product-list__product-name">Apple iPhone 17</span><span class="product-list__price">100 TL</span></div>';
    expect(vatan.parseSearch(doc(vatanCard), 'https://www.vatanbilgisayar.com/arama/x/').offers[0]?.listing.mpn).toBeNull();
  });

  it('takes the JSON-LD list, then product links, then products found in embedded JSON, and says when none is found', () => {
    const base = 'https://www.gratis.com/arama?q=x';
    const ld = { '@type': 'ItemList', itemListElement: [{ '@type': 'Product', name: 'Maybelline Maskara 10 ml', url: '/maybelline-maskara-p-11', offers: { price: '199' } }] };
    expect(gratis.parseSearch(doc(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`), base).method).toBe('json-ld');
    expect(gratis.parseSearch(doc('<ul><li><a href="/loreal-fondoten-p-12"><h5>Loreal Fondöten 30 ml</h5></a> 349 TL <i class="bg-primary-50"><b class="font-bold">299 TL</b></i></li></ul>'), base)).toMatchObject({
      method: 'links',
      offers: [{ price: 349, memberPrice: 299, memberProgram: 'Gratis Gold&Platinum' }],
    });
    const state = { items: [{ name: 'Nivea Krem 100 ml', price: 89, url: '/nivea-krem-p-13' }, { name: 'Dışarıdaki Ürün Adı', price: 89, url: '/baska/yol' }] };
    const embedded = gratis.parseSearch(doc(`<script>window.__STATE__ = ${JSON.stringify(state)}; ${' '.repeat(50)}</script>`), base);
    expect([embedded.method, embedded.offers.map((o) => o.title)]).toEqual(['embedded-json', ['Nivea Krem 100 ml']]);
    expect(gratis.parseSearch(doc('<p>sonuç yok</p>'), base)).toEqual({ offers: [], method: 'none' });
  });

  it('reads LC Waikiki’s catalog variable, with its own lines as the store’s and what has no price left out', () => {
    const catalog = (items: unknown) => `<script>var catalogModel = ${JSON.stringify({ CatalogList: { Items: items } })};</script>`;
    const item = (extra: Record<string, unknown>) => ({ ModelUrl: '/p-o-1', ProductDescription: 'Pamuklu Tişört 100%', PriceValue: 199.99, ...extra });
    const r = lcw.parseSearch(
      doc(
        '<script>var other = 1;</script><script>var catalogModel = {broken};</script>' +
          catalog([
            item({ Brand: 'LCW VISION', DefaultOptionImageUrl: 'https://img.example/1.jpg' }),
            item({ ModelUrl: '/p-o-2', Brand: 'Tonny Black' }),
            item({ ModelUrl: '/p-o-3', Brand: 5 }),
            item({ ModelUrl: '/p-o-4', PriceValue: 0 }),
            item({ ModelUrl: 7 }),
            item({ ProductDescription: 5 }),
          ]),
      ),
      'https://www.lcw.com/arama?q=x',
    );
    expect(r.method).toBe('catalog-model');
    expect(r.offers.map((o) => [o.url, o.price, o.listing.brand, o.imageUrl])).toEqual([
      ['https://www.lcw.com/p-o-1', 199.99, 'LC Waikiki', 'https://img.example/1.jpg'],
      ['https://www.lcw.com/p-o-2', 199.99, 'Tonny Black', null],
      ['https://www.lcw.com/p-o-3', 199.99, 'LC Waikiki', null],
    ]);
    expect(lcw.parseSearch(doc(catalog({})), 'https://www.lcw.com/arama?q=x').method).not.toBe('catalog-model');
  });
});

describe('the page a WebView loaded (gital)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const open = (html: string, href: string) => {
    vi.stubGlobal('document', doc(html));
    vi.stubGlobal('location', { href });
  };

  it('reads it with the same reader the extension uses', () => {
    const search = 'https://www.akakce.com/arama/?q=iphone+17+pro+256';
    open(akakceSearch, search);
    expect(readPage('search', 'akakce')).toEqual(akakce.parseSearch(doc(akakceSearch), search));
    expect(readPage('search', 'nowhere')).toBeNull();

    const sellers = 'https://www.akakce.com/cep-telefonu/en-ucuz-iphone-17-pro-max-256-gb-fiyati,1.html';
    open(akakceProduct, sellers);
    expect(readPage('sellers', 'akakce')).toEqual(akakce.parseProductPage?.(doc(akakceProduct), sellers));
    expect(readPage('sellers', 'amazon')).toBeNull();

    const product = 'https://www.vatanbilgisayar.com/iphone.html';
    open(vatanProduct, product);
    expect(readPage('product', 'vatan')).toEqual(readProductFromDocument(doc(vatanProduct), product));
  });
});

describe('the source catalog', () => {
  it('builds every search URL on its own site', () => {
    for (const s of SOURCE_INFO) expect(hostOf(s.searchUrl('HD9650/90 airfryer'))).toBe(hostOf(s.origin));
    // Vatan's query is a path segment: the slash is dropped.
    expect(SOURCE_INFO.find((s) => s.id === 'vatan')?.searchUrl('HD9650/90')).toBe('https://www.vatanbilgisayar.com/arama/HD9650%2090/');
  });

  it('reads a host without URL, as Hermes may lack it', () => {
    expect(hostOf('HTTPS://WWW.Akakce.com:8443/arama?q=x#y')).toBe('www.akakce.com:8443');
    expect(hostOf('https://www.akakce.com')).toBe('www.akakce.com');
    expect(hostOf('ftp://x.com/a')).toBeNull();
    expect(hostOf('/arama')).toBeNull();
  });
});
