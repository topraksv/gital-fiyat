import type { Offer, SourceKind } from '../domain/index.ts';

export interface ParseResult {
  readonly offers: Offer[];
  /** Which reader produced the offers ("astro", "json-ld", "cards", "links", "embedded-json" or "none"). */
  readonly method: string;
}

export interface SourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly origin: string;
  /** Results are rendered by JavaScript, so they are read from a background tab. */
  readonly renderInTab?: boolean;
  /** The source's search understands manufacturer codes such as MG8H4TU/A. */
  readonly acceptsCodeQueries?: boolean;
  /** Reader written without a real page to test against; confirmed by the first diagnostics capture. */
  readonly experimental?: boolean;
  searchUrl(query: string): string;
  parseSearch(doc: Document, pageUrl: string): ParseResult;
  /** Aggregators: the sellers listed on one of their product pages. */
  parseProductPage?(doc: Document, pageUrl: string): ParseResult;
}
