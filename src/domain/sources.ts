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
}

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

export const CIMRI: SourceInfo = {
  id: 'cimri',
  name: 'Cimri',
  kind: 'aggregator',
  origin: 'https://www.cimri.com',
  searchUrl: (s) => `https://www.cimri.com/arama?q=${q(s)}`,
  acceptsCodeQueries: true,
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
};

export const VATAN: SourceInfo = {
  id: 'vatan',
  name: 'Vatan Bilgisayar',
  kind: 'store',
  origin: 'https://www.vatanbilgisayar.com',
  // The query is a path segment: a slash ("HD9650/90") would end it.
  searchUrl: (s) => `https://www.vatanbilgisayar.com/arama/${q(s.replace(/\//g, ' '))}/`,
  acceptsCodeQueries: true,
};

export const TEKNOSA: SourceInfo = {
  id: 'teknosa',
  name: 'Teknosa',
  kind: 'store',
  origin: 'https://www.teknosa.com',
  searchUrl: (s) => `https://www.teknosa.com/arama/?s=${q(s)}`,
};

export const IKEA: SourceInfo = {
  id: 'ikea',
  name: 'IKEA',
  kind: 'store',
  origin: 'https://www.ikea.com.tr',
  searchUrl: (s) => `https://www.ikea.com.tr/arama/?k=${q(s)}`,
  renderInTab: true,
};

/** All sources in display order: aggregators, marketplaces, stores. */
export const SOURCE_INFO: readonly SourceInfo[] = [AKAKCE, CIMRI, TRENDYOL, HEPSIBURADA, AMAZON, N11, PTTAVM, MEDIAMARKT, VATAN, TEKNOSA, IKEA];

/** The host of an http(s) URL, lower-cased: the engine's ES2022 lib has no `URL`. */
export function hostOf(url: string): string | null {
  return /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null;
}
