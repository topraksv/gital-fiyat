import { isObject, str, type JsonObject } from './jsonld.ts';
import { absoluteUrl, balancedJson, makeOffer } from './parse-utils.ts';
import { genericSource } from './generic.ts';
import type { ParseResult, SourceAdapter } from './types.ts';

const ORIGIN = 'https://www.trendyol.com';
const meta = { id: 'trendyol', name: 'Trendyol', kind: 'store' as const };
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Card markup reader, used when the page has no embedded result data. */
const fallback = genericSource({
  ...meta,
  origin: ORIGIN,
  searchUrl: (s) => `${ORIGIN}/sr?q=${encodeURIComponent(s)}`,
  linkPattern: /-p-\d+/,
  titleSelectors: ['[data-testid="product-name"]', '.prdct-desc-cntnr-name', '[class*="product-name"]', 'h3', 'h2'],
  brandSelectors: ['[data-testid="brand-name"]', '.prdct-desc-cntnr-ttl', '[class*="brand-name"]'],
  priceSelectors: ['[data-testid="price-value"]', '[data-testid="sale-price"]', '.prc-box-dscntd', '[data-testid="price-section"]'],
  memberSelectors: ['[data-testid="ty-plus-price"] .ty-plus-price-value', '[data-testid="ty-plus-strip-view-price"]'],
  noiseSelectors: ['[data-testid="ty-plus-price"]', '[data-testid="ty-plus-strip-view"]'],
  memberProgram: 'Trendyol Plus',
  sponsoredText: /\b(Reklam|Sponsorlu)\b/,
});

/** The search page's own data: window["__single-search-result__PROPS"] = {…, products: [...]}. */
function searchProps(doc: Document): unknown {
  for (const script of Array.from(doc.querySelectorAll('script'))) {
    const text = script.textContent ?? '';
    const at = text.indexOf('__single-search-result__PROPS');
    if (at < 0) continue;
    const eq = text.indexOf('=', at);
    const json = eq > 0 ? balancedJson(text, eq + 1) : null;
    if (!json) continue;
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  }
  return null;
}

function productLists(root: unknown, depth = 0): JsonObject[] {
  if (depth > 8 || root === null || typeof root !== 'object') return [];
  if (Array.isArray(root)) return root.flatMap((x) => productLists(x, depth + 1));
  const o = root as JsonObject;
  const products = o['products'];
  if (Array.isArray(products) && products.some((p) => isObject(p) && p['name'] && p['url'])) return products.filter(isObject);
  return Object.values(o).flatMap((v) => productLists(v, depth + 1));
}

/** "TY Plus" price from the card's price labels, when it is below the sale price. */
function plusPrice(p: JsonObject, price: number | null): number | null {
  const labels = Array.isArray(p['priceLabels']) ? p['priceLabels'].filter(isObject) : [];
  const plus = labels.find((l) => /plus/i.test(str(l['name']) ?? ''));
  const value = plus ? Number(str(plus['value'])) : NaN;
  return Number.isFinite(value) && value > 0 && (price === null || value < price) ? value : null;
}

/**
 * Trendyol search results from the page's embedded data: brand and name apart, sale price, Trendyol
 * Plus price, free shipping and the advert flag. Measured on the owner's capture of 2026-11-23.
 */
function fromProps(doc: Document): ParseResult | null {
  const products = productLists(searchProps(doc));
  if (!products.length) return null;
  const offers = products.flatMap((p) => {
    const name = str(p['name']);
    const url = absoluteUrl(str(p['url']), ORIGIN);
    if (!name || !url) return [];
    const priceObj = isObject(p['price']) ? p['price'] : null;
    const price = num(priceObj?.['current']) ?? num(priceObj?.['discountedPrice']);
    const brand = str(p['brand']) ?? (isObject(p['cleanUrlFragments']) ? str(p['cleanUrlFragments']['brandName']) : null);
    const images = Array.isArray(p['images']) ? p['images'] : [];
    const image = typeof images[0] === 'string' ? absoluteUrl(images[0], 'https://cdn.dsmcdn.com') : null;
    const advert = isObject(p['advert']) ? str(p['advert']['advertId']) : null;
    const member = plusPrice(p, price);
    // Store badges worth showing: lowest-price claims, installments, the official seller badge.
    const tags = (Array.isArray(p['tagDetails']) ? p['tagDetails'].filter(isObject) : [])
      .map((t) => str(t['displayName']) ?? '')
      .filter((t) => /düşük fiyat|taksit|sepette|kupon|indirim/i.test(t));
    if (p['hasOfficialSellerBadge'] === true) tags.push('Resmi satıcı');
    return [
      makeOffer(meta, {
        title: brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name,
        url,
        price,
        memberPrice: member,
        memberProgram: member ? 'Trendyol Plus' : null,
        shipping: p['freeCargo'] === true ? 0 : null,
        imageUrl: image,
        listing: { brand, sponsored: Boolean(advert) || p['cardType'] === 'ADVERT' },
        tags,
      }),
    ];
  });
  return offers.length ? { offers, method: 'embedded-json' } : null;
}

export const trendyol: SourceAdapter = {
  ...fallback,
  parseSearch(doc, pageUrl) {
    return fromProps(doc) ?? fallback.parseSearch(doc, pageUrl);
  },
};
