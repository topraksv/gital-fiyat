import type { SourceKind } from '../domain/index.ts';
import {
  absoluteUrl,
  cardToOffer,
  cardsFromLinks,
  cleanText,
  embeddedJson,
  jsonLdCards,
  productLikeObjects,
  type LinkCardOptions,
  type RawCard,
} from './parse-utils.ts';
import type { ParseResult, SourceAdapter } from './types.ts';

/** Explicit card markup, when known from a real page. */
export interface CardSelectors {
  readonly card: string;
  readonly link: string;
  readonly title: string;
  readonly price: string;
  readonly code?: string;
}

export interface GenericSourceConfig extends LinkCardOptions {
  readonly id: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly origin: string;
  readonly searchUrl: (query: string) => string;
  readonly cards?: CardSelectors;
  readonly memberProgram?: string;
  readonly renderInTab?: boolean;
  readonly acceptsCodeQueries?: boolean;
  readonly experimental?: boolean;
}

/**
 * Builds a source from configuration. Readers are tried in order and the first that finds products wins:
 * known card markup → JSON-LD → product links → JSON embedded in scripts.
 */
export function genericSource(c: GenericSourceConfig): SourceAdapter {
  const meta = { id: c.id, name: c.name, kind: c.kind };
  const toResult = (cards: readonly RawCard[], method: string): ParseResult => ({
    offers: cards.filter((x) => x.title).map((x) => cardToOffer(meta, x, c.memberProgram ?? null)),
    method,
  });

  return {
    ...meta,
    origin: c.origin,
    renderInTab: c.renderInTab,
    acceptsCodeQueries: c.acceptsCodeQueries,
    experimental: c.experimental,
    searchUrl: c.searchUrl,
    parseSearch(doc, pageUrl) {
      if (c.cards) {
        const cards = cardsFromSelectors(doc, pageUrl, c.cards);
        if (cards.length) return toResult(cards, 'cards');
      }
      const ld = jsonLdCards(doc, pageUrl);
      if (ld.length) return toResult(ld, 'json-ld');
      const links = cardsFromLinks(doc, pageUrl, c).filter((x) => x.price !== null);
      if (links.length) return toResult(links, 'links');
      const embedded = embeddedJson(doc).flatMap((json) => productLikeObjects(json, pageUrl, c.linkPattern));
      if (embedded.length) return toResult(embedded, 'embedded-json');
      return { offers: [], method: 'none' };
    },
  };
}

function cardsFromSelectors(doc: Document, base: string, s: CardSelectors): RawCard[] {
  const out: RawCard[] = [];
  for (const card of Array.from(doc.querySelectorAll(s.card))) {
    const url = absoluteUrl(card.querySelector(s.link)?.getAttribute('href'), base);
    const title = cleanText(card.querySelector(s.title)?.textContent);
    if (!url || !title) continue;
    const priceText = cleanText(card.querySelector(s.price)?.textContent);
    const code = s.code ? cleanText(card.querySelector(s.code)?.textContent) || null : null;
    out.push({ title, url, price: parsePrice(priceText), code });
  }
  return out;
}

function parsePrice(text: string): number | null {
  const digits = text.replace(/[^\d.,]/g, '');
  if (!digits) return null;
  // Card prices are written "105.999" or "105.999,00".
  const normalized = digits.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const v = Number(normalized);
  return Number.isFinite(v) && v > 0 ? v : null;
}
