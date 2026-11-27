import type { ParseResult, SourceInfo } from '../domain/index.ts';

/** A source with its reader, which needs the page's DOM. */
export interface SourceAdapter extends SourceInfo {
  parseSearch(doc: Document, pageUrl: string): ParseResult;
  /** Aggregators that list sellers (`listsSellers`): the sellers on one of their product pages. */
  parseProductPage?(doc: Document, pageUrl: string): ParseResult;
}
