import { rankOffers, runSearch as runEngineSearch, type SearchPorts, type SearchRequest, type SearchSnapshot, type ScoreOptions } from '../domain/index.ts';
import type { Settings } from '../data/settings.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import { SOURCES, sourceById } from '../sources/registry.ts';
import type { SourceAdapter } from '../sources/types.ts';
import { allowTabs, fetchHtml, noteParse, type FetchPurpose, type FetchResult } from './fetcher.ts';
import { offersToKeep } from '../data/watch.ts';
import { imageFingerprint } from './images.ts';
import type { FullSearchResult, Message, ParsedProduct } from './messages.ts';

const parseDoc = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

/** Where a small redirect page sends the browser (`<meta http-equiv="refresh" content="1; url=…">`), if anywhere else. */
export function redirectTarget(html: string, base: string): string | null {
  if (html.length > 200_000) return null;
  const content = parseDoc(html).querySelector('meta[http-equiv="refresh" i]')?.getAttribute('content') ?? '';
  const raw = /url\s*=\s*['"]?([^'"]+)/i.exec(content)?.[1];
  if (!raw) return null;
  try {
    const target = new URL(raw, base);
    return target.protocol === 'https:' && target.host !== new URL(base).host ? target.href : null;
  } catch {
    return null;
  }
}

/** The engine's ports in the extension: pages fetched (or read from a background tab) and parsed here. */
export function extensionPorts(signal: AbortSignal): SearchPorts {
  const load = (url: string, sourceId: string, purpose: FetchPurpose, renderInTab?: boolean): Promise<FetchResult> =>
    fetchHtml(url, { sourceId, purpose, renderInTab, signal });
  const read = async <T>(res: FetchResult, url: string, parse: (doc: Document, finalUrl: string) => T, count: (value: T) => number, method: (value: T) => string) => {
    if (res.blocked || !res.ok) return { ok: false as const, blocked: res.blocked, error: res.error ?? `HTTP ${res.status}` };
    const value = parse(parseDoc(res.html), res.finalUrl);
    noteParse(url, count(value), method(value));
    return { ok: true as const, value, finalUrl: res.finalUrl, via: res.via };
  };
  const adapter = (id: string): SourceAdapter => {
    const source = sourceById(id);
    if (!source) throw new Error(`unknown source ${id}`);
    return source;
  };
  return {
    sources: SOURCES,
    readSearch: async (info, url) => {
      const source = adapter(info.id);
      return read(await load(url, source.id, 'search', source.renderInTab), url, (doc, finalUrl) => source.parseSearch(doc, finalUrl), (p) => p.offers.length, (p) => p.method);
    },
    readSellers: async (info, url) => {
      const source = adapter(info.id);
      const parse = source.parseProductPage;
      if (!parse) return { ok: false, blocked: false, error: 'no seller reader' };
      return read(await load(url, source.id, 'product', source.renderInTab), url, parse, (p) => p.offers.length, (p) => p.method);
    },
    readProductPage: async (sourceId, url) => {
      let res = await load(url, sourceId, 'verify');
      // Akakçe's seller link is a page that redirects by script, which a fetch does not run; its target is in the
      // meta refresh.
      const target = res.ok ? redirectTarget(res.html, res.finalUrl) : null;
      if (target) res = await load(target, sourceId, 'verify');
      return read(res, url, readProductFromDocument, (p) => (p ? 1 : 0), (p) => (p ? 'product-page' : 'none'));
    },
    fingerprint: imageFingerprint,
    later: (task, ms) => {
      const timer = setTimeout(task, ms);
      return () => clearTimeout(timer);
    },
  };
}

/** One search in the extension: the engine's pipeline over the extension's ports. */
export function runSearch(
  request: SearchRequest,
  settings: Settings,
  onUpdate: (snapshot: SearchSnapshot) => void,
  signal: AbortSignal,
  scoreOptions?: () => ScoreOptions,
): Promise<void> {
  return runEngineSearch(request, settings, extensionPorts(signal), onUpdate, signal, scoreOptions);
}

/** A tracked offer's store page, read for the service worker, which has no DOM. */
export function parseProduct(html: string, url: string): ParsedProduct {
  const page = readProductFromDocument(parseDoc(html), url);
  return { ok: Boolean(page), price: page?.price ?? null, inStock: page?.inStock ?? null, title: page?.listing.title ?? null, brand: page?.listing.brand ?? null };
}

/** A tracked item's 6-hourly full search, run in the offscreen document without opening tabs. */
export async function backgroundSearch(message: Extract<Message, { type: 'full-search' }>): Promise<FullSearchResult> {
  allowTabs(false);
  let last = null as SearchSnapshot | null;
  const settings = {
    ...message.settings,
    // Sources drawn in a tab cannot run in the background.
    disabledSources: [...message.settings.disabledSources, ...SOURCES.filter((s) => s.renderInTab).map((s) => s.id)],
    verifyTop: Math.min(message.settings.verifyTop, 4),
  };
  try {
    await runSearch(message.request, settings, (s) => (last = s), new AbortController().signal, () => message.options);
    // The engine's last update is its 'done', which only a cancelled run skips, and this run is never cancelled.
    const snap = last as unknown as SearchSnapshot;
    const unread = [
      ...SOURCES.filter((s) => s.renderInTab).map((s) => s.id),
      ...snap.sources.filter((s) => s.state === 'blocked' || s.state === 'error').map((s) => s.id),
    ];
    // A run that reached no store is no search: the saved offers are read again on their own pages.
    return { ok: snap.sources.some((s) => s.state === 'ok' || s.state === 'empty'), offers: offersToKeep(rankOffers(snap.results)), unread };
  } catch (e) {
    return { ok: false, offers: [], unread: [], error: String(e) };
  }
}
