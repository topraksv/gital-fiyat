import { isObject, str, type JsonObject } from './jsonld.ts';
import { absoluteUrl, astroIslandProps, cardToOffer, cardsFromLinks, jsonLdCards, makeOffer } from './parse-utils.ts';
import type { SourceAdapter } from './types.ts';

const ORIGIN = 'https://www.akakce.com';
const meta = { id: 'akakce', name: 'Akakçe', kind: 'aggregator' as const };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const list = (v: unknown): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);

/** Akakçe lists membership prices as separate vendors ("Trendyol Plus"). */
const MEMBER_VENDOR = /\b(plus|premium|prime)\b/i;

/**
 * Akakçe renders data into Astro island props:
 * - search: SearchWrapper → searchData.productList.products[] (name, mkName, price, countOfPrices, url)
 * - product page: PgViewContent → initialPgList[] (one row per seller: pgName, price, shipPrice, vdName, pgNick)
 * Measured 2026-11-23.
 */
export const akakce: SourceAdapter = {
  ...meta,
  origin: ORIGIN,
  acceptsCodeQueries: true,
  searchUrl: (q) => `${ORIGIN}/arama/?q=${encodeURIComponent(q)}`,

  parseSearch(doc, pageUrl) {
    const props = astroIslandProps(doc, 'SearchWrapper');
    const data = isObject(props?.['searchData']) ? props['searchData'] : null;
    const productList = isObject(data?.['productList']) ? data['productList'] : null;
    const offers = list(productList?.['products']).flatMap((p) => {
      const name = str(p['name']);
      const url = absoluteUrl(str(p['url']), ORIGIN);
      if (!name || !url) return [];
      // Each product's own category is the first path segment ("/plaj-semsiyesi/en-ucuz-…");
      // the search's related categories describe the whole search, not this product.
      const category = new URL(url).pathname.split('/')[1]?.replace(/-/g, ' ') ?? null;
      const colors = Array.isArray(p['colorVariants']) ? p['colorVariants'].filter((c) => typeof c === 'string') : [];
      return [
        makeOffer(meta, {
          title: name,
          url,
          price: num(p['price']),
          sellerCount: num(p['countOfPrices']),
          imageUrl: str(p['imageUrl']),
          listing: {
            brand: str(p['mkName']),
            category,
            color: colors.length === 1 ? (colors[0] as string) : null,
          },
        }),
      ];
    });
    if (offers.length) return { offers, method: 'astro' };

    const ld = jsonLdCards(doc, pageUrl);
    if (ld.length) return { offers: ld.map((c) => cardToOffer(meta, c)), method: 'json-ld' };
    const links = cardsFromLinks(doc, pageUrl, { linkPattern: /,\d{6,}\.html/ });
    return { offers: links.map((c) => cardToOffer(meta, c)), method: links.length ? 'links' : 'none' };
  },

  parseProductPage(doc, pageUrl) {
    const props = astroIslandProps(doc, 'PgViewContent');
    const metadata = isObject(props?.['metadata']) ? props['metadata'] : null;
    const brand = str(metadata?.['mkName']);
    const offers = list(props?.['initialPgList']).flatMap((row) => {
      const title = str(row['pgName']);
      const price = num(row['price']);
      if (!title) return [];
      const vendor = str(row['vdName']) ?? 'Mağaza';
      const params = isObject(row['params']) ? row['params'] : null;
      const redirect = str(params?.['f']);
      const url = redirect ? `${ORIGIN}${decodeURIComponent(redirect)}` : pageUrl;
      const member = MEMBER_VENDOR.test(vendor) ? vendor : null;
      return [
        makeOffer(
          meta,
          {
            title,
            url,
            price: member ? null : price,
            memberPrice: member ? price : null,
            memberProgram: member,
            seller: [vendor, str(row['pgNick'])].filter(Boolean).join(' · '),
            shipping: typeof row['shipPrice'] === 'number' ? row['shipPrice'] : null,
            imageUrl: str(row['imageUrl']),
            deliveryText: str(row['deliveryText']),
            updatedAt: str(row['lastUpdateTime']),
            listing: { brand },
          },
          `pg-${str(row['pgCode']) ?? url}`,
        ),
      ];
    });
    return { offers, method: offers.length ? 'astro' : 'none' };
  },
};
