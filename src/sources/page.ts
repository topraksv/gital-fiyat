import type { ParseResult, ProductPage } from '../domain/index.ts';
import { readProductFromDocument } from './product-reader.ts';
import { sourceById } from './registry.ts';

export type PageKind = 'search' | 'sellers' | 'product';

/**
 * Reads the page this runs in with the extension's own readers. gital injects it into the WebView that loaded
 * the page (`npm run release:gital` builds it as `gitalFiyat.readPage`) and sends the answer back as JSON.
 */
export function readPage(kind: PageKind, sourceId: string): ParseResult | ProductPage | null {
  if (kind === 'product') return readProductFromDocument(document, location.href);
  const source = sourceById(sourceId);
  if (!source) return null;
  if (kind === 'search') return source.parseSearch(document, location.href);
  return source.parseProductPage?.(document, location.href) ?? null;
}
