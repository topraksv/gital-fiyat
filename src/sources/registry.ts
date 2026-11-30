import { akakce } from './akakce.ts';
import { amazon } from './amazon.ts';
import { trendyol } from './trendyol.ts';
import { genericSource } from './generic.ts';
import { absoluteUrl, balancedJson, cardToOffer, cleanText, type RawCard } from './parse-utils.ts';
import {
  DEFACTO, DR, FLO, GRATIS, GURGENCLER, HEPSIBURADA, IKEA, ITOPYA, KARACA, KITAPYURDU, KOCTAS, KOTON, LCW, MEDIAMARKT, N11, PTTAVM,
  TEKNOSA, VATAN, VIVENSE,
} from '../domain/index.ts';
import type { SourceAdapter } from './types.ts';

// Every reader is tested on a real page: plain requests (Akakçe, Amazon, MediaMarkt, Vatan) or the
// owner's diagnostics capture of 2026-11-23 (Trendyol, Hepsiburada, N11, PttAVM, Teknosa, IKEA).
// A reader added without such a page is marked experimental until one is captured.
// Epey is not a source: it failed on every search in the owner's browser (docs/ARCHITECTURE.md
// "The sources run side by side and none is trusted alone").

export const hepsiburada = genericSource({
  ...HEPSIBURADA,
  linkPattern: /-pm?-[A-Za-z0-9]{6,}/,
  titleSelectors: ['[data-test-id="product-card-name"]', 'h3', 'h2'],
  priceSelectors: ['[data-test-id^="final-price"]', '[data-test-id="price-current-price"]', '[class*="finalPrice"]', '[data-test-id="default-price"]'],
  noiseSelectors: ['[data-test-id="prev-price"]', '[data-test-id="payment-options"]', '[data-test-id="see-earnings"]', '[data-test-id^="affordability"]', '[data-test-id="vas"]'],
  sponsoredText: /\bReklam\b/,
});

export const n11 = genericSource({
  ...N11,
  linkPattern: /\/urun\/[^?#]*-\d+/,
  sponsoredHref: /adBidding=true/,
  basketPrice: /SEPETTE\s*([\d.,]+)\s*TL/i,
});

export const pttavm = genericSource({
  ...PTTAVM,
  linkPattern: /-p-\d+/,
});

export const mediamarkt = genericSource({
  ...MEDIAMARKT,
  linkPattern: /\/tr\/product\/_/,
});

export const vatan = genericSource({
  ...VATAN,
  linkPattern: /vatanbilgisayar\.com\/[a-z0-9-]+\.html$/,
  cards: {
    card: '.product-list--list-page',
    link: 'a.product-list-link',
    title: '.product-list__product-name',
    price: '.product-list__price',
    code: '.product-list__product-code',
  },
});

export const teknosa = genericSource({
  ...TEKNOSA,
  linkPattern: /-p-\d+/,
});

export const ikea = genericSource({
  ...IKEA,
  linkPattern: /\/urun\//,
});

export const itopya = genericSource({
  ...ITOPYA,
  linkPattern: /_u\d+$/,
  basketPrice: /Sepette\s*([\d.,]+)\s*TL/i,
});

export const gurgencler = genericSource({
  ...GURGENCLER,
  linkPattern: /^https:\/\/www\.gurgencler\.com\.tr\/[a-z0-9-]+$/,
  cards: {
    card: '#eln-product-products li.product-item',
    link: 'a.product-item-link',
    title: 'a.product-item-link',
    price: '.special-price .price, .regular-price .price',
  },
});

export const koctas = genericSource({
  ...KOCTAS,
  linkPattern: /\/p\/\d+$/,
  cards: {
    card: 'ul.prd-wrapper > li.gtmProductClick',
    link: 'a[href*="/p/"]',
    title: '.plp-item-name',
    // The "Sepette N TL" badge is the price to pay; the two alternatives exclude each other, so document order is moot.
    price: '.prd-badge3, .prd-body:not(:has(.prd-badge3)) .prd-price-last',
  },
});

export const karaca = genericSource({
  ...KARACA,
  linkPattern: /\/urun\//,
});

export const vivense = genericSource({
  ...VIVENSE,
  linkPattern: /\.html$/,
  cards: {
    card: '.product-list > .product-card',
    link: 'a.product-link',
    title: '.product-name',
    price: '.last-price',
  },
});

export const dr = genericSource({
  ...DR,
  linkPattern: /\/urunno=\d+/,
  cards: {
    card: '.js-prd-item',
    link: 'a.js-search-prd-item',
    title: '.seo-heading a',
    // The "Sepette" campaign card writes its old price first and the price to pay after it.
    price: '.prd-price, .campaign-price > span:not(.campaign-price-old)',
  },
});

export const kitapyurdu = genericSource({
  ...KITAPYURDU,
  linkPattern: /\/kitap\/[^/?#]+\/\d+\.html/,
  // The page repeats its products in "searched for" and "reference" carousels: only the result grid is read.
  cards: {
    card: '.ky-products-container .ky-product:has(.ky-product-sell-price)',
    link: 'a.ky-product-title',
    title: 'a.ky-product-title',
    price: '.ky-product-sell-price',
  },
});

export const koton = genericSource({
  ...KOTON,
  houseBrand: 'Koton',
  linkPattern: /-\d{6,}\/$/,
  cards: {
    card: '.product-item__info',
    link: '.product-item__info-name a',
    title: '.product-item__info-name a',
    price: '.product-item__info-price pz-price',
  },
});

export const defacto = genericSource({
  ...DEFACTO,
  houseBrand: 'DeFacto',
  linkPattern: /-\d{6,}(?:\?|$)/,
  cards: {
    card: '.product-card',
    link: 'a.product-card__title--name',
    title: 'a.product-card__title--name',
    price: '.base-price:not(.lined-base-price)',
  },
});

export const flo = genericSource({
  ...FLO,
  linkPattern: /^\/urun\/[^?#]+-\d{6,}$/,
  // The brand sits in a span of its own next to the name. The price to pay is the "Sepette" one; the
  // crossed-out price sits beside it.
  cards: {
    card: '.product.product-list',
    link: 'a[href^="/urun/"]',
    title: '.product__name-description',
    brand: '.product__name-brand',
    price: '.product-pricing-one__price',
  },
});

export const gratis = genericSource({
  ...GRATIS,
  linkPattern: /-p-\d+$/,
  titleSelectors: ['h5'],
  // Under the price a green box with the "Gold&Platinum Özel Fiyat" (members only) carries the add button.
  memberSelectors: ['[class*="bg-primary-50"] .font-bold'],
  memberProgram: 'Gratis Gold&Platinum',
});

const lcwGeneric = genericSource({ ...LCW, houseBrand: 'LC Waikiki', linkPattern: /-o-\d+$/ });

/**
 * LC Waikiki renders its list in the browser from `var catalogModel = {…}`, a script variable the generic
 * embedded-JSON reader does not take. `PriceValue` is the price its own analytics event reports for the item
 * (`Price` is the list price before the basket discount).
 */
export const lcw: SourceAdapter = {
  ...lcwGeneric,
  parseSearch(doc, pageUrl) {
    const cards: RawCard[] = [];
    for (const script of Array.from(doc.querySelectorAll('script'))) {
      const text = script.textContent ?? '';
      const at = text.indexOf('var catalogModel = ');
      const json = at < 0 ? null : balancedJson(text, at + 'var catalogModel = '.length);
      if (!json) continue;
      let items: unknown;
      try {
        items = (JSON.parse(json) as { CatalogList?: { Items?: unknown } }).CatalogList?.Items;
      } catch {
        continue;
      }
      for (const it of Array.isArray(items) ? (items as Record<string, unknown>[]) : []) {
        const url = absoluteUrl(typeof it['ModelUrl'] === 'string' ? it['ModelUrl'] : null, pageUrl);
        const title = cleanText(typeof it['ProductDescription'] === 'string' ? it['ProductDescription'] : '');
        const price = typeof it['PriceValue'] === 'number' && it['PriceValue'] > 0 ? it['PriceValue'] : null;
        if (!url || !title) continue;
        const image = typeof it['DefaultOptionImageUrl'] === 'string' ? it['DefaultOptionImageUrl'] : null;
        // `Brand` names the maker ("TONNY BLACK"); the store's own lines (LCW VISION, XSIDE) are LC Waikiki's.
        const named = typeof it['Brand'] === 'string' ? cleanText(it['Brand']) : '';
        const brand = !named || /^(?:lcw|lc waikiki|xside)\b/i.test(named) ? 'LC Waikiki' : named;
        cards.push({ title, url, price, brand, image });
      }
    }
    if (!cards.length) return lcwGeneric.parseSearch(doc, pageUrl);
    return { offers: cards.filter((c) => c.price !== null).map((c) => cardToOffer(lcw, c)), method: 'catalog-model' };
  },
};

/** All sources in display order: aggregators, marketplaces, stores. */
export const SOURCES: readonly SourceAdapter[] = [
  akakce,
  trendyol,
  hepsiburada,
  amazon,
  n11,
  pttavm,
  mediamarkt,
  vatan,
  teknosa,
  ikea,
  itopya,
  gurgencler,
  koctas,
  karaca,
  vivense,
  dr,
  kitapyurdu,
  koton,
  defacto,
  flo,
  gratis,
  lcw,
];

export function sourceById(id: string): SourceAdapter | undefined {
  return SOURCES.find((s) => s.id === id);
}

/** The source whose site a URL belongs to. */
export function sourceForUrl(url: string): SourceAdapter | undefined {
  try {
    const host = new URL(url).hostname;
    return SOURCES.find((s) => new URL(s.origin).hostname === host);
  } catch {
    return undefined;
  }
}
