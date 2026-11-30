import type { CategoryId } from './dictionaries/categories.ts';
import type { SourceKind } from './offers/types.ts';

/**
 * A source as the search pipeline sees it: where to search and how. Its reader, which needs a page's DOM,
 * lives in `src/sources/`; gital runs the same readers inside a WebView and needs these URLs without them.
 */
export interface SourceInfo {
  readonly id: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly origin: string;
  searchUrl(query: string): string;
  /** Results are rendered by JavaScript, so they are read from a background tab. */
  readonly renderInTab?: boolean;
  /** The source's search understands manufacturer codes such as MG8H4TU/A. */
  readonly acceptsCodeQueries?: boolean;
  /** Reader written without a real page to test against; confirmed by the first diagnostics capture. */
  readonly experimental?: boolean;
  /** An aggregator whose product page lists one row per seller. */
  readonly listsSellers?: boolean;
  /** The kinds of product the store sells; a store without it sells everything. */
  readonly sells?: readonly CategoryId[];
}

// From the live run of 2026-11-29: these stores answered every other kind with rows of other products only.
const ELECTRONICS: readonly CategoryId[] = [
  'phone', 'tablet', 'laptop', 'desktop', 'monitor', 'tv', 'audio', 'wearable', 'console', 'camera', 'computer-parts',
  'large-appliance', 'small-appliance', 'accessory',
];
const HOME: readonly CategoryId[] = ['furniture', 'home', 'kitchen', 'textile', 'outdoor', 'office'];

const q = encodeURIComponent;

export const AKAKCE: SourceInfo = {
  id: 'akakce',
  name: 'Akakçe',
  kind: 'aggregator',
  origin: 'https://www.akakce.com',
  searchUrl: (s) => `https://www.akakce.com/arama/?q=${q(s)}`,
  acceptsCodeQueries: true,
  listsSellers: true,
};

export const TRENDYOL: SourceInfo = {
  id: 'trendyol',
  name: 'Trendyol',
  kind: 'store',
  origin: 'https://www.trendyol.com',
  searchUrl: (s) => `https://www.trendyol.com/sr?q=${q(s)}`,
};

export const HEPSIBURADA: SourceInfo = {
  id: 'hepsiburada',
  name: 'Hepsiburada',
  kind: 'store',
  origin: 'https://www.hepsiburada.com',
  searchUrl: (s) => `https://www.hepsiburada.com/ara?q=${q(s)}`,
};

export const AMAZON: SourceInfo = {
  id: 'amazon',
  name: 'Amazon TR',
  kind: 'store',
  origin: 'https://www.amazon.com.tr',
  searchUrl: (s) => `https://www.amazon.com.tr/s?k=${q(s)}`,
};

export const N11: SourceInfo = {
  id: 'n11',
  name: 'N11',
  kind: 'store',
  origin: 'https://www.n11.com',
  searchUrl: (s) => `https://www.n11.com/arama?q=${q(s)}`,
};

export const PTTAVM: SourceInfo = {
  id: 'pttavm',
  name: 'PttAVM',
  kind: 'store',
  origin: 'https://www.pttavm.com',
  searchUrl: (s) => `https://www.pttavm.com/arama?q=${q(s)}`,
};

export const MEDIAMARKT: SourceInfo = {
  id: 'mediamarkt',
  name: 'MediaMarkt',
  kind: 'store',
  origin: 'https://www.mediamarkt.com.tr',
  searchUrl: (s) => `https://www.mediamarkt.com.tr/tr/search.html?query=${q(s)}`,
  acceptsCodeQueries: true,
  sells: ELECTRONICS,
};

export const VATAN: SourceInfo = {
  id: 'vatan',
  name: 'Vatan Bilgisayar',
  kind: 'store',
  origin: 'https://www.vatanbilgisayar.com',
  // The query is a path segment: a slash ("HD9650/90") would end it.
  searchUrl: (s) => `https://www.vatanbilgisayar.com/arama/${q(s.replace(/\//g, ' '))}/`,
  acceptsCodeQueries: true,
  sells: ELECTRONICS,
};

export const TEKNOSA: SourceInfo = {
  id: 'teknosa',
  name: 'Teknosa',
  kind: 'store',
  origin: 'https://www.teknosa.com',
  searchUrl: (s) => `https://www.teknosa.com/arama/?s=${q(s)}`,
  sells: ELECTRONICS,
};

export const IKEA: SourceInfo = {
  id: 'ikea',
  name: 'IKEA',
  kind: 'store',
  origin: 'https://www.ikea.com.tr',
  searchUrl: (s) => `https://www.ikea.com.tr/arama/?k=${q(s)}`,
  renderInTab: true,
  sells: HOME,
};

export const ITOPYA: SourceInfo = {
  id: 'itopya',
  name: 'İtopya',
  kind: 'store',
  origin: 'https://www.itopya.com',
  searchUrl: (s) => `https://www.itopya.com/ara?bul=${q(s)}`,
  sells: ['laptop', 'desktop', 'monitor', 'computer-parts', 'accessory', 'audio', 'console'],
};

export const GURGENCLER: SourceInfo = {
  id: 'gurgencler',
  name: 'Gürgençler',
  kind: 'store',
  origin: 'https://www.gurgencler.com.tr',
  searchUrl: (s) => `https://www.gurgencler.com.tr/catalogsearch/result/?q=${q(s)}`,
  sells: ['phone', 'tablet', 'laptop', 'desktop', 'audio', 'wearable', 'accessory'],
};

export const KOCTAS: SourceInfo = {
  id: 'koctas',
  name: 'Koçtaş',
  kind: 'store',
  origin: 'https://www.koctas.com.tr',
  searchUrl: (s) => `https://www.koctas.com.tr/search?q=${q(s)}`,
  sells: ['tool', 'home', 'furniture', 'kitchen', 'textile', 'outdoor', 'small-appliance', 'large-appliance'],
};

export const KARACA: SourceInfo = {
  id: 'karaca',
  name: 'Karaca',
  kind: 'store',
  origin: 'https://www.karaca.com',
  searchUrl: (s) => `https://www.karaca.com/product/search?q=${q(s)}`,
  sells: ['kitchen', 'small-appliance', 'textile', 'home'],
};

export const VIVENSE: SourceInfo = {
  id: 'vivense',
  name: 'Vivense',
  kind: 'store',
  origin: 'https://www.vivense.com',
  searchUrl: (s) => `https://www.vivense.com/arama?q=${q(s)}`,
  sells: ['furniture', 'home', 'textile', 'outdoor'],
};

export const DR: SourceInfo = {
  id: 'dr',
  name: 'D&R',
  kind: 'store',
  origin: 'https://www.dr.com.tr',
  searchUrl: (s) => `https://www.dr.com.tr/search?q=${q(s)}`,
  sells: ['toy', 'office'],
};

export const KITAPYURDU: SourceInfo = {
  id: 'kitapyurdu',
  name: 'Kitapyurdu',
  kind: 'store',
  origin: 'https://www.kitapyurdu.com',
  searchUrl: (s) => `https://www.kitapyurdu.com/index.php?route=product/search&filter_name=${q(s)}`,
  sells: ['office'],
};

export const LCW: SourceInfo = {
  id: 'lcw',
  name: 'LC Waikiki',
  kind: 'store',
  origin: 'https://www.lcw.com',
  searchUrl: (s) => `https://www.lcw.com/arama?q=${q(s)}`,
  sells: ['clothing', 'shoes', 'bag', 'baby', 'textile'],
};

export const KOTON: SourceInfo = {
  id: 'koton',
  name: 'Koton',
  kind: 'store',
  origin: 'https://www.koton.com',
  searchUrl: (s) => `https://www.koton.com/list/?search_text=${q(s)}`,
  sells: ['clothing', 'shoes', 'bag', 'jewelry'],
};

export const DEFACTO: SourceInfo = {
  id: 'defacto',
  name: 'DeFacto',
  kind: 'store',
  origin: 'https://www.defacto.com.tr',
  searchUrl: (s) => `https://www.defacto.com.tr/arama?q=${q(s)}`,
  sells: ['clothing', 'shoes', 'bag', 'baby'],
};

export const FLO: SourceInfo = {
  id: 'flo',
  name: 'FLO',
  kind: 'store',
  origin: 'https://www.flo.com.tr',
  searchUrl: (s) => `https://www.flo.com.tr/search?q=${q(s)}`,
  sells: ['shoes', 'clothing', 'bag', 'sports'],
};

export const GRATIS: SourceInfo = {
  id: 'gratis',
  name: 'Gratis',
  kind: 'store',
  origin: 'https://www.gratis.com',
  searchUrl: (s) => `https://www.gratis.com/search?q=${q(s)}`,
  sells: ['beauty', 'baby'],
};

/** All sources in display order: aggregators, marketplaces, stores. */
export const SOURCE_INFO: readonly SourceInfo[] = [AKAKCE, TRENDYOL, HEPSIBURADA, AMAZON, N11, PTTAVM, MEDIAMARKT, VATAN, TEKNOSA, IKEA,
  ITOPYA, GURGENCLER, KOCTAS, KARACA, VIVENSE, DR, KITAPYURDU,
  LCW, KOTON, DEFACTO, FLO, GRATIS,
];

/** The host of an http(s) URL, lower-cased: the engine's ES2022 lib has no `URL`. */
export function hostOf(url: string): string | null {
  return /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null;
}
