import { findTrPrices } from '../domain/index.ts';
import { cardToOffer, cardsFromLinks, type RawCard } from './parse-utils.ts';
import type { SourceAdapter } from './types.ts';

const ORIGIN = 'https://www.cimri.com';
const meta = { id: 'cimri', name: 'Cimri', kind: 'aggregator' as const };
const searchUrl = (q: string) => `${ORIGIN}/arama?q=${encodeURIComponent(q)}`;

/**
 * Cimri renders search results as cards inside [data-module="products"]: the product name (h3 and the
 * card's title attribute), the image, the lowest price and the logo of the store that has it. The card
 * has no link (its click is handled by a script), so the offer links to a Cimri search for the exact
 * name, where the product is the first result. Measured on the owner's capture of 2026-11-23.
 */
function productCards(doc: Document): RawCard[] {
  const cards: RawCard[] = [];
  for (const module of Array.from(doc.querySelectorAll('[data-module="products"]'))) {
    for (const card of Array.from(module.children)) {
      const title = (card.querySelector('[title]')?.getAttribute('title') ?? card.querySelector('h3')?.textContent ?? '').trim();
      if (!title) continue;
      const images = Array.from(card.querySelectorAll('img'));
      const productImage = images.find((img) => (img.getAttribute('alt') ?? '') === title) ?? images[0];
      const store = images.find((img) => img !== productImage && img.getAttribute('alt'))?.getAttribute('alt') ?? null;
      const price = findTrPrices(card.textContent ?? '')[0] ?? null;
      cards.push({ title, url: searchUrl(title), price, image: productImage?.getAttribute('src') ?? null, brand: null, sellerCount: null, seller: store });
    }
  }
  return cards;
}

export const cimri: SourceAdapter = {
  ...meta,
  origin: ORIGIN,
  acceptsCodeQueries: true,
  searchUrl,

  parseSearch(doc, pageUrl) {
    const cards = productCards(doc);
    if (cards.length) {
      return { offers: cards.map((c) => cardToOffer(meta, c)), method: 'cards' };
    }
    // Earlier page versions linked each product ("/kategori/en-ucuz-…-fiyatlari,123").
    const links = cardsFromLinks(doc, pageUrl, {
      linkPattern: /^(?:https:\/\/www\.cimri\.com)?\/(?!arama|market|finans|blog|kampanya)[a-z0-9-]+\/en-ucuz-[a-z0-9-]*fiyatlari,[a-z]?\d+$/,
    });
    return { offers: links.map((c) => cardToOffer(meta, c)), method: links.length ? 'links' : 'none' };
  },
};
