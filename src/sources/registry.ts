import { akakce } from './akakce.ts';
import { amazon } from './amazon.ts';
import { cimri } from './cimri.ts';
import { trendyol } from './trendyol.ts';
import { genericSource } from './generic.ts';
import type { SourceAdapter } from './types.ts';

const q = encodeURIComponent;

// Every reader is tested on a real page: plain requests (Akakçe, Amazon, MediaMarkt, Vatan) or the
// owner's diagnostics capture of 2026-11-23 (Trendyol, Hepsiburada, N11, PttAVM, Teknosa, Cimri, IKEA).
// A reader added without such a page is marked experimental until one is captured.
// Epey is not a source: it failed on every search in the owner's browser (docs/ARCHITECTURE.md
// "The sources run side by side and none is trusted alone").

export const hepsiburada = genericSource({
  id: 'hepsiburada',
  name: 'Hepsiburada',
  kind: 'store',
  origin: 'https://www.hepsiburada.com',
  searchUrl: (s) => `https://www.hepsiburada.com/ara?q=${q(s)}`,
  linkPattern: /-pm?-[A-Za-z0-9]{6,}/,
  titleSelectors: ['[data-test-id="product-card-name"]', 'h3', 'h2'],
  priceSelectors: ['[data-test-id^="final-price"]', '[data-test-id="price-current-price"]', '[class*="finalPrice"]', '[data-test-id="default-price"]'],
  noiseSelectors: ['[data-test-id="prev-price"]', '[data-test-id="payment-options"]', '[data-test-id="see-earnings"]', '[data-test-id^="affordability"]', '[data-test-id="vas"]'],
  sponsoredText: /\bReklam\b/,
});

export const n11 = genericSource({
  id: 'n11',
  name: 'N11',
  kind: 'store',
  origin: 'https://www.n11.com',
  searchUrl: (s) => `https://www.n11.com/arama?q=${q(s)}`,
  linkPattern: /\/urun\/[^?#]*-\d+/,
  sponsoredHref: /adBidding=true/,
  basketPrice: /SEPETTE\s*([\d.,]+)\s*TL/i,
});

export const pttavm = genericSource({
  id: 'pttavm',
  name: 'PttAVM',
  kind: 'store',
  origin: 'https://www.pttavm.com',
  searchUrl: (s) => `https://www.pttavm.com/arama?q=${q(s)}`,
  linkPattern: /-p-\d+/,
});

export const mediamarkt = genericSource({
  id: 'mediamarkt',
  name: 'MediaMarkt',
  kind: 'store',
  origin: 'https://www.mediamarkt.com.tr',
  searchUrl: (s) => `https://www.mediamarkt.com.tr/tr/search.html?query=${q(s)}`,
  linkPattern: /\/tr\/product\/_/,
  acceptsCodeQueries: true,
});

export const vatan = genericSource({
  id: 'vatan',
  name: 'Vatan Bilgisayar',
  kind: 'store',
  origin: 'https://www.vatanbilgisayar.com',
  // The query is a path segment: a slash ("HD9650/90") would end it.
  searchUrl: (s) => `https://www.vatanbilgisayar.com/arama/${q(s.replace(/\//g, ' '))}/`,
  linkPattern: /vatanbilgisayar\.com\/[a-z0-9-]+\.html$/,
  cards: {
    card: '.product-list--list-page',
    link: 'a.product-list-link',
    title: '.product-list__product-name',
    price: '.product-list__price',
    code: '.product-list__product-code',
  },
  acceptsCodeQueries: true,
});

export const teknosa = genericSource({
  id: 'teknosa',
  name: 'Teknosa',
  kind: 'store',
  origin: 'https://www.teknosa.com',
  searchUrl: (s) => `https://www.teknosa.com/arama/?s=${q(s)}`,
  linkPattern: /-p-\d+/,
});

export const ikea = genericSource({
  id: 'ikea',
  name: 'IKEA',
  kind: 'store',
  origin: 'https://www.ikea.com.tr',
  searchUrl: (s) => `https://www.ikea.com.tr/arama/?k=${q(s)}`,
  linkPattern: /\/urun\//,
  renderInTab: true,
});

/** All sources in display order: aggregators, marketplaces, stores. */
export const SOURCES: readonly SourceAdapter[] = [
  akakce,
  cimri,
  trendyol,
  hepsiburada,
  amazon,
  n11,
  pttavm,
  mediamarkt,
  vatan,
  teknosa,
  ikea,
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
