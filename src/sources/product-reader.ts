import { parseTrPrice, stripSiteSuffix } from '../domain/index.ts';
import { hasType, inLira, isObject, jsonLdObjects, offersForeign, productFromJsonLd, str, type JsonLdProduct, type JsonObject } from './jsonld.ts';

const text = (el: Element | null | undefined): string | null => el?.textContent?.replace(/\s+/g, ' ').trim() || null;
const meta = (doc: Document, key: string): string | null =>
  doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')?.trim() || null;

/**
 * The product on a page, and `name`: the name the page gives it, for gital's wish. The listing's title is the
 * one matching reads, the most informative candidate, which can be the shop's whole `<title>` sentence.
 */
export interface ReadProduct extends JsonLdProduct {
  readonly name: string | null;
}

/** A picture made whole against the page (JSON-LD's is often relative), the secure one first. */
function pictureOf(candidates: readonly (string | null | undefined)[], base: string): string | null {
  const whole = candidates.flatMap((src) => {
    try {
      return src ? [new URL(src, base).href] : [];
    } catch {
      return [];
    }
  });
  return whole.find((src) => src.startsWith('https:')) ?? whole[0] ?? null;
}

/** Stores that sell only their own brand: their structured "brand" field often holds the series. */
const SITE_BRANDS: Readonly<Record<string, string>> = {
  'www.ikea.com.tr': 'IKEA',
  'ikea.com.tr': 'IKEA',
};

/** Spec-table labels (folded) that hold a manufacturer code or a barcode. */
const CODE_LABELS = /^(?:model kodu|model no|model numarasi|uretici kodu|uretici parca no|mpn|parca numarasi)$/;
const BARCODE_LABELS = /^(?:barkod|barkod no|ean|gtin|ean kodu)$/;

const foldLabel = (s: string): string =>
  s
    .replace(/[Iİ]/g, (c) => (c === 'I' ? 'ı' : 'i'))
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[:：]\s*$/, '')
    .trim();

/**
 * Reads the product shown on a page: a site-specific reader (Amazon), then JSON-LD, then OpenGraph.
 * Picks the most informative title (the H1 often carries the size that the structured name lacks),
 * the breadcrumb as category, codes from the spec table, and the main image.
 * Returns null on pages that are not a single product.
 */
export function readProductFromDocument(doc: Document, url: string): ReadProduct | null {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    // Keep empty host.
  }
  if (/(^|\.)amazon\.com\.tr$/.test(host)) {
    const amazon = readAmazonProduct(doc, url);
    if (amazon) return amazon;
  }

  const objects = jsonLdObjects(doc);
  const products = objects.filter((o) => hasType(o, 'Product') || hasType(o, 'ProductGroup'));
  const main = products.find((p) => p['offers'] !== undefined) ?? products[0];
  const fromLd = main ? productFromJsonLd(main) : null;
  const ogType = meta(doc, 'og:type');
  const ogPrice = meta(doc, 'product:price:amount') ?? meta(doc, 'og:price:amount');
  const ogTitle = meta(doc, 'og:title');
  if (!fromLd && !(ogTitle && (ogType === 'product' || ogPrice))) return null;

  const ldName = fromLd?.listing.title ?? null;
  const h1 = text(doc.querySelector('h1'));
  const title = bestTitle([ldName, h1, ogTitle, doc.title], ldName);
  const codes = specCodes(doc);
  // JSON-LD's price is already the lira's; past it, a currency said anywhere else leaves the page unpriced.
  const itemCurrency = doc.querySelector('[itemprop="priceCurrency"]');
  const lira =
    [meta(doc, 'product:price:currency'), meta(doc, 'og:price:currency'), itemCurrency?.getAttribute('content') ?? text(itemCurrency)].every(inLira) &&
    !offersForeign([main?.['offers'], ...(Array.isArray(main?.['hasVariant']) ? main['hasVariant'].map((v) => (isObject(v) ? v['offers'] : null)) : [])]);
  const price = fromLd?.price ?? (lira ? (parseTrPrice(ogPrice) ?? domPrice(doc)) : null);
  const own = ldName ?? h1;
  const name = nameOf(own, ogTitle ?? (doc.title || null));
  const siteBrand = SITE_BRANDS[host];
  return {
    listing: {
      ...fromLd?.listing,
      title,
      brand: siteBrand ?? fromLd?.listing.brand ?? meta(doc, 'product:brand'),
      category: breadcrumb(objects, doc) ?? fromLd?.listing.category ?? null,
      mpn: fromLd?.listing.mpn ?? codes.mpn,
      gtin: fromLd?.listing.gtin ?? codes.gtin,
      price,
    },
    price,
    url: fromLd?.url ?? url,
    image: pictureOf([fromLd?.image, meta(doc, 'og:image')], url),
    inStock: fromLd?.inStock ?? null,
    name,
  };
}

/** Removes site names and trailing codes: "MORUM bej 80x250 cm yolluk - 00624164 | IKEA" → "MORUM bej 80x250 cm yolluk". */
function cleanCandidate(s: string): string {
  return s
    .split(/\s[|｜]\s/)[0]!
    .replace(/\s[-–]\s*[\dA-Z.\-/]{6,}\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The name the page gives its product, less what shops write after it: "… Fiyatları ve Özellikleri" even in
 * JSON-LD (N11). A `<title>` or og:title also loses its last " - Shop". Not `cleanTitle`: its colon and seller
 * cuts read a result row, and on a page's own name they cut "LEGO Star Wars: Millennium Falcon 75192".
 */
function nameOf(own: string | null, sentence: string | null): string | null {
  const name = own ? cleanCandidate(own) : sentence ? cleanCandidate(sentence).replace(/\s[-–]\s[^-–]{2,30}$/, '') : '';
  return stripSiteSuffix(name) || null;
}

/**
 * Amazon writes its sales copy after a colon and a space: "Apple iPhone 17 Pro 256 GB: 6,3 inç ekran, …". The
 * tail goes when the head already names a model, by a number, and is the shorter part: "LEGO Star Wars: …",
 * "URBAN Care No: 4 …" and a lens's "F:1.8" stay whole (measured on the live pools' Amazon titles).
 */
function amazonName(title: string | null): string | null {
  const name = nameOf(title, null);
  const colon = name?.search(/:\s/) ?? -1;
  if (!name || colon < 0) return name;
  const head = name.slice(0, colon).trim();
  return /\d/.test(head) && head.length < name.length - colon ? head : name;
}

const SPEC_PATTERN = /\d\s*(?:x|×)\s*\d|\d\s*(?:gb|tb|ml|lt|litre|kg|cm|mm|inç|inch|")/i;

/** The candidate with a size or capacity and the most words wins; the structured name breaks ties. */
function bestTitle(candidates: readonly (string | null)[], ldName: string | null): string {
  let best = ldName ? cleanCandidate(ldName) : '';
  let bestScore = -1;
  for (const raw of candidates) {
    if (!raw) continue;
    const c = cleanCandidate(raw);
    if (c.length < 4 || c.length > 220) continue;
    const words = c.split(' ').length;
    const containsName = ldName ? c.toLowerCase().includes(cleanCandidate(ldName).toLowerCase().split(',')[0] ?? '') : false;
    const score = (SPEC_PATTERN.test(c) ? 3 : 0) + Math.min(words, 14) + (containsName ? 2 : 0) + (raw === ldName ? 0.5 : 0);
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/** Breadcrumb as "Ev Tekstili > Halılar > Yolluklar", from JSON-LD or the page. */
function breadcrumb(objects: readonly JsonObject[], doc: Document): string | null {
  const list = objects.find((o) => hasType(o, 'BreadcrumbList'));
  const items = Array.isArray(list?.['itemListElement']) ? list['itemListElement'] : [];
  const names = items
    .map((el) => (isObject(el) ? (str(el['name']) ?? (isObject(el['item']) ? str(el['item']['name']) : null)) : null))
    .filter((n): n is string => Boolean(n));
  if (names.length >= 2) return names.slice(0, -1).join(' > ');
  const crumbs = Array.from(doc.querySelectorAll('[aria-label*="breadcrumb" i] a, [class*="breadcrumb" i] a'))
    .map((a) => text(a))
    .filter((t): t is string => Boolean(t) && (t?.length ?? 0) < 60);
  return crumbs.length >= 2 ? crumbs.join(' > ') : null;
}

/** Manufacturer code and barcode from spec tables (th/td, dt/dd, "Label: value" list items). */
function specCodes(doc: Document): { mpn: string | null; gtin: string | null } {
  let mpn: string | null = null;
  let gtin: string | null = null;
  const take = (label: string, value: string | null) => {
    if (!value) return;
    const l = foldLabel(label);
    if (!mpn && CODE_LABELS.test(l)) mpn = value;
    if (!gtin && BARCODE_LABELS.test(l) && /^\d{8,14}$/.test(value.replace(/\s/g, ''))) gtin = value.replace(/\s/g, '');
  };
  for (const row of Array.from(doc.querySelectorAll('tr')).slice(0, 300)) {
    const cells = row.querySelectorAll('th, td');
    if (cells.length >= 2) take(text(cells[0]) ?? '', text(cells[1]));
  }
  for (const dt of Array.from(doc.querySelectorAll('dt')).slice(0, 300)) {
    const dd = dt.nextElementSibling;
    if (dd?.tagName.toLowerCase() === 'dd') take(text(dt) ?? '', text(dd));
  }
  for (const li of Array.from(doc.querySelectorAll('li')).slice(0, 600)) {
    const m = /^([^:]{2,30}):\s*(.{2,40})$/.exec(text(li) ?? '');
    if (m?.[1] && m[2]) take(m[1], m[2]);
  }
  return { mpn, gtin };
}

/** Price written in common page markup when structured data has none. */
function domPrice(doc: Document): number | null {
  const itemprop = doc.querySelector('[itemprop="price"]');
  const candidates = [
    itemprop?.getAttribute('content'),
    text(itemprop),
    doc.querySelector('[data-price]')?.getAttribute('data-price'),
    text(doc.querySelector('.product-list__price')),
  ];
  for (const c of candidates) {
    const p = parseTrPrice(c ?? null);
    if (p) return p;
  }
  return null;
}

/** Amazon product pages have no JSON-LD; the phone's page has `#title` and `#main-image` instead. */
function readAmazonProduct(doc: Document, url: string): ReadProduct | null {
  const title = text(doc.querySelector('#productTitle')) ?? text(doc.querySelector('#title'));
  if (!title) return null;
  const priceText =
    text(doc.querySelector('#corePrice_feature_div .a-offscreen')) ??
    text(doc.querySelector('#corePriceDisplay_desktop_feature_div .a-offscreen')) ??
    text(doc.querySelector('#apex_desktop .a-offscreen')) ??
    text(doc.querySelector('.a-price:not(.a-text-price) .a-offscreen'));
  const byline = text(doc.querySelector('#bylineInfo')) ?? '';
  // The byline's apostrophe is a typographic one ("Samsung Store’u ziyaret edin"); the overview table names it too.
  const brand =
    /Marka:\s*(.+)$/i.exec(byline)?.[1] ??
    /^(.+?)\s+Store['’]?u ziyaret edin/i.exec(byline)?.[1] ??
    text(doc.querySelector('tr.po-brand td:last-child'));
  const color =
    text(doc.querySelector('#variation_color_name .selection')) ?? text(doc.querySelector('#inline-twister-expanded-dimension-text-color_name'));
  const availability = text(doc.querySelector('#availability')) ?? '';
  const crumbs = Array.from(doc.querySelectorAll('#wayfinding-breadcrumbs_feature_div a'))
    .map((a) => text(a))
    .filter(Boolean);
  const price = parseTrPrice(priceText);
  const picture = doc.querySelector('#landingImage, #main-image');
  return {
    listing: {
      title,
      brand,
      color,
      price,
      category: crumbs.length ? crumbs.join(' > ') : null,
      ...specCodes(doc),
    },
    price,
    url,
    // The full size: `src` is the 300-pixel preview, blurred on a phone's screen.
    image: picture?.getAttribute('data-old-hires') || picture?.getAttribute('data-a-hires') || (picture?.getAttribute('src') ?? null),
    inStock: availability ? !/stokta yok|mevcut değil|currently unavailable/i.test(availability) : null,
    name: amazonName(title),
  };
}
