import { rankOffers, type SearchSnapshot } from '../domain/index.ts';
import { admitted, type FullSearchResult, type Message, type OffscreenParseResponse, type ParsedProduct } from '../services/messages.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import { offersToKeep } from '../data/watch.ts';
import { allowTabs } from '../services/fetcher.ts';
import { runSearch } from '../services/search.ts';
import { SOURCES } from '../sources/registry.ts';

// The service worker has no DOM: store pages of tracked items are parsed here, and the 6-hourly full
// search of a tracked item runs here too (without opening tabs).
allowTabs(false);

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!admitted(message?.type, sender.url, chrome.runtime.getURL(''))) return false;
  switch (message.type) {
    case 'offscreen-parse': {
      const doc = new DOMParser().parseFromString(message.html, 'text/html');
      sendResponse({ ok: true, text: doc.querySelector('#x')?.textContent ?? '' } satisfies OffscreenParseResponse);
      return false;
    }
    case 'parse-product': {
      const page = readProductFromDocument(new DOMParser().parseFromString(message.html, 'text/html'), message.url);
      sendResponse({ ok: Boolean(page), price: page?.price ?? null, inStock: page?.inStock ?? null, title: page?.listing.title ?? null } satisfies ParsedProduct);
      return false;
    }
    case 'full-search': {
      let last: SearchSnapshot | null = null;
      const settings = {
        ...message.settings,
        // Sources drawn in a tab cannot run in the background.
        disabledSources: [...message.settings.disabledSources, ...SOURCES.filter((s) => s.renderInTab).map((s) => s.id)],
        verifyTop: Math.min(message.settings.verifyTop, 4),
      };
      runSearch(message.request, settings, (s) => (last = s), new AbortController().signal, () => message.options)
        .then(() => {
          const snap = last as SearchSnapshot | null;
          sendResponse({ ok: Boolean(snap), offers: snap ? offersToKeep(rankOffers(snap.results)) : [] } satisfies FullSearchResult);
        })
        .catch((e: unknown) => sendResponse({ ok: false, offers: [], error: String(e) } satisfies FullSearchResult));
      return true;
    }
    default:
      return false;
  }
});
