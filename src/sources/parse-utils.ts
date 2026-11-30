import { findTrPrices, parseTrPrice, withoutTracking, type ListingInput, type Offer } from '../domain/index.ts';
import {
  brandName,
  hasType,
  imageOf,
  isObject,
  jsonLdObjects,
  productFromJsonLd,
  str,
  type JsonObject,
} from './jsonld.ts';
import type { SourceAdapter } from './types.ts';

/** A product card read from a search page, before it becomes an Offer. */
export interface RawCard {
  readonly title: string;
  readonly url: string;
  readonly price: number | null;
  readonly memberPrice?: number | null;
  readonly brand?: string | null;
  readonly image?: string | null;
  readonly code?: string | null;
  readonly sponsored?: boolean;
  readonly sellerCount?: number | null;
  /** The store a comparison site shows the price for. */
  readonly seller?: string | null;
}

export interface OfferDraft {
  readonly title: string;
  readonly url: string;
  readonly price: number | null;
  readonly memberPrice?: number | null;
  readonly memberProgram?: string | null;
  readonly seller?: string | null;
  readonly shipping?: number | null;
  readonly imageUrl?: string | null;
  readonly inStock?: boolean | null;
  readonly deliveryText?: string | null;
  readonly updatedAt?: string | null;
  readonly sellerCount?: number | null;
  readonly listing?: Partial<ListingInput>;
  readonly tags?: readonly string[];
}

type SourceMeta = Pick<SourceAdapter, 'id' | 'name' | 'kind'>;

export function makeOffer(source: SourceMeta, draft: OfferDraft, key?: string): Offer {
  const d = { ...draft, url: withoutTracking(draft.url) };
  return {
    id: `${source.id}:${key ?? d.url.split('#')[0]}`,
    sourceId: source.id,
    sourceName: source.name,
    sourceKind: source.kind,
    seller: d.seller ?? null,
    title: d.title,
    url: d.url,
    price: d.price,
    memberPrice: d.memberPrice ?? null,
    memberProgram: d.memberProgram ?? null,
    shipping: d.shipping ?? null,
    imageUrl: d.imageUrl ?? null,
    inStock: d.inStock ?? null,
    deliveryText: d.deliveryText ?? null,
    updatedAt: d.updatedAt ?? null,
    sellerCount: d.sellerCount ?? null,
    listing: { title: d.title, price: d.price ?? d.memberPrice ?? null, ...d.listing },
    verified: false,
    ...(d.tags?.length ? { tags: d.tags } : {}),
  };
}

export function cardToOffer(source: SourceMeta, card: RawCard, memberProgram: string | null = null): Offer {
  return makeOffer(source, {
    title: card.title,
    url: card.url,
    price: card.price,
    memberPrice: card.memberPrice ?? null,
    memberProgram: card.memberPrice ? memberProgram : null,
    imageUrl: card.image ?? null,
    sellerCount: card.sellerCount ?? null,
    seller: card.seller ?? null,
    listing: { brand: card.brand ?? null, mpn: card.code ?? null, sponsored: card.sponsored ?? false },
  });
}

export function absoluteUrl(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

export const cleanText = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const textOf = (el: Element | null | undefined): string => cleanText(el?.textContent);

/** Astro "props" attributes encode every value as [type, value]; type 0 = plain, 1 = array. */
export function decodeAstro(value: unknown): unknown {
  if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
    const [type, data] = value as [number, unknown];
    if (type === 0) return isObject(data) ? mapValues(data) : data;
    if (type === 1) return Array.isArray(data) ? data.map(decodeAstro) : data;
    return data;
  }
  if (isObject(value)) return mapValues(value);
  return value;
}

const mapValues = (o: JsonObject): JsonObject => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, decodeAstro(v)]));

/** Props of the first <astro-island> whose component URL contains `component`. */
export function astroIslandProps(doc: Document, component: string): JsonObject | null {
  for (const el of Array.from(doc.querySelectorAll('astro-island'))) {
    if (!(el.getAttribute('component-url') ?? '').includes(component)) continue;
    const raw = el.getAttribute('props');
    if (!raw) continue;
    try {
      const decoded = decodeAstro(JSON.parse(raw));
      return isObject(decoded) ? decoded : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Product cards from JSON-LD: ItemList elements or several Product objects. */
export function jsonLdCards(doc: Document, base: string): RawCard[] {
  const objects = jsonLdObjects(doc);
  const items: JsonObject[] = [];
  for (const o of objects) {
    if (hasType(o, 'ItemList') && Array.isArray(o['itemListElement'])) {
      for (const el of o['itemListElement']) {
        const item = isObject(el) && isObject(el['item']) ? el['item'] : el;
        if (isObject(item) && (hasType(item, 'Product') || item['offers'] !== undefined)) items.push(item);
      }
    }
  }
  if (items.length === 0) {
    const products = objects.filter((o) => hasType(o, 'Product'));
    if (products.length > 1) items.push(...products);
  }
  const cards: RawCard[] = [];
  for (const item of items) {
    const p = productFromJsonLd(item);
    const url = absoluteUrl(p?.url, base);
    if (!p || !url) continue;
    cards.push({ title: p.listing.title, url, price: p.price, brand: p.listing.brand ?? null, image: p.image, code: p.listing.mpn ?? null });
  }
  return cards;
}

/** JSON embedded in scripts: application/json, __NEXT_DATA__, window.__STATE__ = {...}. */
export function embeddedJson(doc: Document): unknown[] {
  const out: unknown[] = [];
  for (const script of Array.from(doc.querySelectorAll('script'))) {
    const type = script.getAttribute('type') ?? '';
    const text = script.textContent ?? '';
    if (type === 'application/ld+json' || text.length < 50) continue;
    if (type === 'application/json' || script.id === '__NEXT_DATA__') {
      try {
        out.push(JSON.parse(text));
      } catch {
        // Not JSON.
      }
      continue;
    }
    for (const m of text.matchAll(/(?:window\.)?__[A-Z0-9_]+__\s*=\s*/g)) {
      const json = balancedJson(text, m.index + m[0].length);
      if (!json) continue;
      try {
        out.push(JSON.parse(json));
      } catch {
        // Not JSON (JavaScript object literal).
      }
    }
  }
  return out;
}

export function balancedJson(text: string, start: number): string | null {
  const open = text[start];
  if (open !== '{' && open !== '[') return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

const PRICE_KEYS = ['price', 'salePrice', 'sellingPrice', 'discountedPrice', 'finalPrice', 'currentPrice', 'minPrice', 'lowPrice'];
const NESTED_PRICE_KEYS = ['sellingPrice', 'discountedPrice', 'finalPrice', 'current', 'value', 'amount', 'price'];

function priceOf(v: unknown): number | null {
  if (typeof v === 'number') return v > 0 ? v : null;
  if (isObject(v)) {
    for (const k of NESTED_PRICE_KEYS) {
      const p = priceOf(v[k]);
      if (p !== null) return p;
    }
    return null;
  }
  return parseTrPrice(str(v));
}

/** Objects anywhere in a JSON tree that look like products (title + price + url). */
export function productLikeObjects(root: unknown, base: string, urlPattern?: RegExp, limit = 150): RawCard[] {
  const out: RawCard[] = [];
  const seen = new Set<string>();
  const visit = (v: unknown, depth: number): void => {
    if (depth > 14 || out.length >= limit) return;
    if (Array.isArray(v)) {
      for (const x of v) visit(x, depth + 1);
      return;
    }
    if (!isObject(v)) return;
    const title = str(v['name']) ?? str(v['title']) ?? str(v['productName']);
    const key = PRICE_KEYS.find((k) => v[k] !== undefined);
    const price = key ? priceOf(v[key]) : null;
    const href = str(v['url']) ?? str(v['link']) ?? str(v['href']) ?? str(v['productUrl']);
    if (title && title.length >= 6 && price && href && (!urlPattern || urlPattern.test(href))) {
      const url = absoluteUrl(href, base);
      if (url && !seen.has(url)) {
        seen.add(url);
        out.push({ title, url, price, brand: brandName(v['brand']), image: imageOf(v['image'] ?? v['imageUrl']) });
      }
    }
    for (const x of Object.values(v)) visit(x, depth + 1);
  };
  visit(root, 0);
  return out;
}

export interface LinkCardOptions {
  readonly linkPattern: RegExp;
  readonly titleSelectors?: readonly string[];
  readonly brandSelectors?: readonly string[];
  readonly priceSelectors?: readonly string[];
  readonly memberSelectors?: readonly string[];
  readonly noiseSelectors?: readonly string[];
  readonly sponsoredText?: RegExp;
  readonly sponsoredHref?: RegExp;
  /** A price written as e.g. "SEPETTE 98.499 TL" wins over the others. */
  readonly basketPrice?: RegExp;
}

/** Old prices, installment amounts and similar numbers that are not the price to pay. */
const GENERIC_NOISE = [
  'del', 's', 'strike', '[class*="old-price"]', '[class*="oldPrice"]', '[class*="prev-price"]', '[class*="prevPrice"]',
  '[class*="original-price"]', '[class*="originalPrice"]', '[class*="list-price"]', '[class*="installment"]',
  '[class*="taksit"]', '[class*="strikethrough"]',
];

const keyOf = (href: string): string => href.split(/[?#]/)[0] ?? href;

/**
 * Generic search-result reader: groups links that point at product pages, climbs to the element that
 * contains only that product, and reads title and price from it.
 */
export function cardsFromLinks(doc: Document, base: string, o: LinkCardOptions): RawCard[] {
  const groups = new Map<string, HTMLAnchorElement[]>();
  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    const href = a.getAttribute('href') ?? '';
    if (!o.linkPattern.test(href)) continue;
    const key = keyOf(href);
    const list = groups.get(key);
    if (list) list.push(a);
    else groups.set(key, [a]);
  }
  const cards: RawCard[] = [];
  for (const [key, links] of groups) {
    const first = links[0];
    if (!first) continue;
    const card = cardContainer(first, key, o.linkPattern);
    const title = pickTitle(card, links, o);
    const price = pickPrice(card, o);
    const url = absoluteUrl(first.getAttribute('href'), base);
    if (!title || !url) continue;
    const href = first.getAttribute('href') ?? '';
    cards.push({
      title,
      url,
      price: price.price,
      memberPrice: price.member,
      image: imageIn(card, base),
      sponsored: Boolean(o.sponsoredHref?.test(href) || o.sponsoredText?.test(textOf(card))),
    });
  }
  return cards;
}

function cardContainer(anchor: Element, key: string, pattern: RegExp): Element {
  let el: Element = anchor;
  for (let depth = 0; depth < 8 && el.parentElement; depth++) {
    const parent: Element = el.parentElement;
    const keys = new Set(
      Array.from(parent.querySelectorAll('a[href]'))
        .map((a) => a.getAttribute('href') ?? '')
        .filter((h) => pattern.test(h))
        .map(keyOf),
    );
    keys.delete(key);
    if (keys.size > 0) break;
    el = parent;
  }
  return el;
}

function firstText(root: Element, selectors: readonly string[] | undefined): string {
  for (const sel of selectors ?? []) {
    const t = textOf(root.querySelector(sel));
    if (t) return t;
  }
  return '';
}

function pickTitle(card: Element, links: readonly Element[], o: LinkCardOptions): string {
  const isPrice = (t: string) => /\d\s*(?:TL|₺)/.test(t);
  const candidates = [
    firstText(card, o.titleSelectors),
    ...links.map((a) => cleanText(a.getAttribute('title'))),
    ...Array.from(card.querySelectorAll('img[alt]')).map((img) => cleanText(img.getAttribute('alt'))),
    textOf(card.querySelector('h1, h2, h3, h4')),
    textOf(card.querySelector('[class*="name"], [class*="title"]')),
    ...links.map((a) => textOf(a)),
  ].filter((t) => t.length >= 6 && !isPrice(t));
  let title = candidates[0] ?? '';
  const brand = firstText(card, o.brandSelectors);
  if (brand && title && !title.toLowerCase().startsWith(brand.toLowerCase())) title = `${brand} ${title}`;
  return title.slice(0, 300);
}

function pickPrice(card: Element, o: LinkCardOptions): { price: number | null; member: number | null } {
  const member = o.memberSelectors?.length ? parseTrPrice(firstText(card, o.memberSelectors)) : null;
  const clone = card.cloneNode(true) as Element;
  for (const sel of [...GENERIC_NOISE, ...(o.noiseSelectors ?? [])]) {
    for (const n of Array.from(clone.querySelectorAll(sel))) n.remove();
  }
  if (o.basketPrice) {
    const m = o.basketPrice.exec(textOf(clone));
    const basket = m ? parseTrPrice(m[1]) : null;
    if (basket) return { price: basket, member };
  }
  const selected = o.priceSelectors?.length ? parseTrPrice(firstText(clone, o.priceSelectors)) : null;
  if (selected) return { price: selected, member };
  const prices = findTrPrices(textOf(clone)).filter((p) => p !== member);
  if (prices.length === 0) return { price: null, member };
  const max = Math.max(...prices);
  return { price: Math.min(...prices.filter((p) => p >= 0.3 * max)), member };
}

function imageIn(card: Element, base: string): string | null {
  const img = card.querySelector('img');
  if (!img) return null;
  return absoluteUrl(img.getAttribute('src') ?? img.getAttribute('data-src') ?? img.getAttribute('data-original'), base);
}
