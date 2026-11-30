import { parseTrPrice, type ListingInput } from '../domain/index.ts';

export type JsonObject = { [key: string]: unknown };

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** Some sites HTML-encode text inside JSON ("Y&#x131;ld&#x131;z"). */
export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

export const str = (v: unknown): string | null => {
  if (typeof v === 'string') return decodeEntities(v).trim() || null;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
};

/** Every JSON-LD object on the page, with arrays and @graph flattened. */
export function jsonLdObjects(doc: Document): JsonObject[] {
  const out: JsonObject[] = [];
  for (const script of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    try {
      collect(JSON.parse(script.textContent ?? ''), out);
    } catch {
      // Broken JSON-LD is common; skip it.
    }
  }
  return out;
}

function collect(value: unknown, out: JsonObject[]): void {
  if (Array.isArray(value)) {
    for (const v of value) collect(v, out);
    return;
  }
  if (!isObject(value)) return;
  out.push(value);
  // Teknosa's @graph is a single Product; MediaMarkt wraps its ProductGroup in a BuyAction's object.
  for (const key of ['@graph', 'object', 'mainEntity']) if (value[key] !== undefined) collect(value[key], out);
}

export function hasType(o: JsonObject, type: string): boolean {
  const t = o['@type'];
  return t === type || (Array.isArray(t) && t.includes(type));
}

export function brandName(v: unknown): string | null {
  if (Array.isArray(v)) return brandName(v[0]);
  if (isObject(v)) return str(v['name']);
  return str(v);
}

/** No currency said, or the lira's. */
export const inLira = (currency: unknown): boolean => /^(?:TRY|TL|₺)?$/i.test(str(currency) ?? '');

/** Whether an Offer, AggregateOffer (with the offers it holds) or list of offers names a currency other than the lira. */
export const offersForeign = (offers: unknown): boolean =>
  Array.isArray(offers) ? offers.some(offersForeign) : isObject(offers) && (!inLira(offers['priceCurrency']) || offersForeign(offers['offers']));

/** Lowest price of an Offer, AggregateOffer or list of offers. */
export function offerPrice(offers: unknown): number | null {
  if (Array.isArray(offers)) {
    const prices = offers.map(offerPrice).filter((p): p is number => p !== null);
    return prices.length ? Math.min(...prices) : null;
  }
  if (!isObject(offers)) return null;
  // A price in another currency is not one the owner pays in lira.
  if (!inLira(offers['priceCurrency'])) return null;
  const spec = isObject(offers['priceSpecification']) ? offers['priceSpecification']['price'] : null;
  return parseTrPrice(str(offers['price']) ?? str(offers['lowPrice']) ?? str(spec));
}

export function offerInStock(offers: unknown): boolean | null {
  const first = Array.isArray(offers) ? offers[0] : offers;
  const availability = isObject(first) ? str(first['availability']) : null;
  if (!availability) return null;
  if (/InStock|LimitedAvailability|PreOrder/i.test(availability)) return true;
  if (/OutOfStock|SoldOut|Discontinued/i.test(availability)) return false;
  return null;
}

export function imageOf(v: unknown): string | null {
  if (Array.isArray(v)) return imageOf(v[0]);
  // ImageObject's url or contentUrl may be a list too (Trendyol).
  if (isObject(v)) return imageOf(v['url'] ?? v['contentUrl']);
  return str(v);
}

/** schema.org itemCondition of the (first) offer: a refurbished or used item its title may not admit. */
function offerCondition(offers: unknown): 'refurbished' | 'used' | 'display' | undefined {
  const first = Array.isArray(offers) ? offers[0] : offers;
  const raw = isObject(first) ? (str(first['itemCondition']) ?? '') : '';
  if (/Refurbished/i.test(raw)) return 'refurbished';
  if (/Used/i.test(raw)) return 'used';
  if (/Damaged/i.test(raw)) return 'display';
  return undefined;
}

export interface JsonLdProduct {
  readonly listing: ListingInput;
  readonly price: number | null;
  readonly url: string | null;
  readonly image: string | null;
  readonly inStock: boolean | null;
}

const pathOf = (u: string | null): string | null => {
  try {
    return u ? new URL(u, 'https://x').pathname : null;
  } catch {
    return null;
  }
};

/**
 * The variant a ProductGroup's own page shows: the one with the group's sku, url or name (MediaMarkt). With
 * several and none of them named, none: another variant's colour must not become the page's.
 */
function shownVariant(p: JsonObject): JsonObject | null {
  if (!hasType(p, 'ProductGroup') || !Array.isArray(p['hasVariant'])) return null;
  const variants = p['hasVariant'].filter(isObject);
  const sku = str(p['sku']);
  const path = pathOf(str(p['url']));
  const name = str(p['name']);
  const shown = variants.find(
    (v) => (sku && str(v['sku']) === sku) || (path && pathOf(str(v['url'])) === path) || (name && str(v['name']) === name),
  );
  return shown ?? (variants.length === 1 || !name ? (variants[0] ?? null) : null);
}

/** Reads a schema.org Product (or the variant of a ProductGroup its page shows). */
export function productFromJsonLd(p: JsonObject): JsonLdProduct | null {
  const variant = shownVariant(p);
  const name = str(p['name']) ?? (variant ? str(variant['name']) : null);
  if (!name) return null;
  const pick = (key: string) => str(p[key]) ?? (variant ? str(variant[key]) : null);
  const offers = p['offers'] ?? variant?.['offers'];
  const price = offerPrice(offers);
  const category = str(p['category']);
  return {
    listing: {
      title: name,
      brand: brandName(p['brand']) ?? (variant ? brandName(variant['brand']) : null),
      gtin: pick('gtin13') ?? pick('gtin') ?? pick('gtin12') ?? pick('gtin14') ?? pick('gtin8'),
      mpn: pick('mpn'),
      sku: pick('sku'),
      color: pick('color'),
      category,
      price,
      condition: offerCondition(offers),
    },
    price,
    url: str(p['url']),
    image: imageOf(p['image'] ?? variant?.['image']),
    inStock: offerInStock(offers),
  };
}
