import { akakce } from './akakce.ts';
import { amazon } from './amazon.ts';
import { cimri } from './cimri.ts';
import { trendyol } from './trendyol.ts';
import { genericSource } from './generic.ts';
import { HEPSIBURADA, IKEA, MEDIAMARKT, N11, PTTAVM, TEKNOSA, VATAN } from '../domain/index.ts';
import type { SourceAdapter } from './types.ts';

// Every reader is tested on a real page: plain requests (Akakçe, Amazon, MediaMarkt, Vatan) or the
// owner's diagnostics capture of 2026-11-23 (Trendyol, Hepsiburada, N11, PttAVM, Teknosa, Cimri, IKEA).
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
