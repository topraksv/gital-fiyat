import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import { extractIdentity, hostOf, rankOffers, scoreOffers, SOURCE_INFO } from '../../src/domain/index.ts';
import { akakce } from '../../src/sources/akakce.ts';
import { amazon } from '../../src/sources/amazon.ts';
import { mediamarkt, vatan } from '../../src/sources/registry.ts';
import { readProductFromDocument } from '../../src/sources/product-reader.ts';
import { readPage } from '../../src/sources/page.ts';
import akakceSearch from '../fixtures/pages/akakce-search.html?raw';
import akakceProduct from '../fixtures/pages/akakce-product.html?raw';
import amazonSearch from '../fixtures/pages/amazon-search.html?raw';
import amazonProduct from '../fixtures/pages/amazon-product.html?raw';
import mediamarktSearch from '../fixtures/pages/mediamarkt-search.html?raw';
import vatanSearch from '../fixtures/pages/vatan-search.html?raw';
import vatanProduct from '../fixtures/pages/vatan-product.html?raw';
import pazaramaProduct from '../fixtures/pages/pazarama-product.html?raw';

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
    ] as const) {
      const p = readProductFromDocument(doc(html), url);
      expect(p?.listing.title.length).toBeGreaterThan(5);
      expect(p?.price).toBeGreaterThan(0);
    }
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
