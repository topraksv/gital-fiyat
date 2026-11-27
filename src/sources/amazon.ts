import { AMAZON, parseTrPrice } from '../domain/index.ts';
import { cleanText, makeOffer } from './parse-utils.ts';
import type { SourceAdapter } from './types.ts';

const meta = { id: AMAZON.id, name: AMAZON.name, kind: AMAZON.kind };

/** Search results are div[data-component-type="s-search-result"] with a data-asin (measured 2026-11-23). */
export const amazon: SourceAdapter = {
  ...AMAZON,
  parseSearch(doc) {
    const offers = Array.from(doc.querySelectorAll('[data-component-type="s-search-result"][data-asin]')).flatMap((item) => {
      const asin = item.getAttribute('data-asin');
      const h2 = item.querySelector('h2');
      const title = cleanText(h2?.getAttribute('aria-label') ?? h2?.textContent);
      if (!asin || !title) return [];
      const priceEl = Array.from(item.querySelectorAll('.a-price .a-offscreen')).find(
        (el) => !el.closest('.a-text-price'),
      );
      const sponsored = /^sponsorlu/i.test(title) || item.querySelector('.puis-sponsored-label-text') !== null;
      return [
        makeOffer(meta, {
          title,
          url: `${AMAZON.origin}/dp/${asin}`,
          price: parseTrPrice(priceEl?.textContent),
          imageUrl: item.querySelector('img.s-image')?.getAttribute('src') ?? null,
          listing: { sponsored },
        }),
      ];
    });
    return { offers, method: offers.length ? 'cards' : 'none' };
  },
};
