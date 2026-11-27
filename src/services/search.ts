import {
  compareIdentities,
  dedupeOffers,
  extractIdentity,
  generateQueries,
  rankOffers,
  scoreOffers,
  type Identity,
  type ListingInput,
  type Offer,
  type ScoredOffer,
  type ScoreOptions,
  type SearchQuery,
} from '../domain/index.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import type { Settings } from '../data/settings.ts';
import { SOURCES, sourceById } from '../sources/registry.ts';
import type { SourceAdapter } from '../sources/types.ts';
import { fetchHtml, noteParse } from './fetcher.ts';
import { imageFingerprint } from './images.ts';

export type SourceState = 'waiting' | 'running' | 'ok' | 'empty' | 'blocked' | 'error' | 'disabled';

export interface SourceStatus {
  readonly id: string;
  readonly name: string;
  readonly state: SourceState;
  readonly count: number;
  readonly detail: string;
  readonly experimental: boolean;
  /** Reader that produced the results ("json-ld", "cards", "none"), for the source health check. */
  readonly method: string;
}

export interface AggregatePage {
  readonly title: string;
  readonly url: string;
  readonly sellerCount: number | null;
}

export type SearchPhase = 'search' | 'expand' | 'images' | 'verify' | 'done';

export interface SearchRequest {
  readonly listing: ListingInput;
  /** Main image of the searched product, when it came from a page. */
  readonly imageUrl?: string | null;
  readonly pageUrl?: string | null;
}

export interface SearchSnapshot {
  readonly request: SearchRequest;
  readonly reference: Identity;
  readonly queries: readonly SearchQuery[];
  readonly results: readonly ScoredOffer[];
  readonly sources: readonly SourceStatus[];
  readonly aggregatePages: readonly AggregatePage[];
  readonly phase: SearchPhase;
  readonly startedAt: number;
  /** Milliseconds from the start: first offer shown, first "Birebir aynı" offer, end. */
  readonly timings: { readonly firstOffer: number | null; readonly firstSame: number | null; readonly done: number | null };
}

const IMAGE_LIMIT = 80;
const IMAGES_AT_ONCE = 6;

const parseDoc = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

function queriesFor(source: SourceAdapter, queries: readonly SearchQuery[], count: number): SearchQuery[] {
  const text = queries.filter((q) => q.kind !== 'code').slice(0, Math.max(1, count));
  const code = source.acceptsCodeQueries ? queries.find((q) => q.kind === 'code') : undefined;
  return code ? [...text, code] : text;
}

/**
 * The offers a source returned already answer the search: three that are the product or a real
 * alternative (a code query still runs until the product itself is found).
 */
function enoughFound(reference: Identity, found: readonly Offer[], codeQuery: boolean): boolean {
  const scored = scoreOffers(reference, found);
  if (codeQuery) return scored.some((s) => s.match.band === 'same');
  return scored.filter((s) => s.match.band === 'same' || s.match.band === 'near' || s.match.band === 'similar').length >= 3;
}

async function inBatches<T>(items: readonly T[], size: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await task(item);
    }
  });
  await Promise.all(workers);
}

/**
 * One search:
 * 1. every enabled source in parallel;
 * 2. the best aggregator product pages, to list their sellers (marked as matched by the aggregator);
 * 3. image fingerprints of the searched product and the candidates;
 * 4. the stores' own product pages for the best offers, to confirm live price, stock and warranty.
 */
export async function runSearch(
  request: SearchRequest,
  settings: Settings,
  onUpdate: (snapshot: SearchSnapshot) => void,
  signal: AbortSignal,
  /** Memberships, accepted differences and the owner's verdicts; read on every update. */
  scoreOptions: () => ScoreOptions = () => ({}),
): Promise<void> {
  let referenceListing: ListingInput = request.listing;
  let reference = extractIdentity(referenceListing);
  const queries = generateQueries(reference);
  const startedAt = Date.now();
  const statuses = new Map<string, SourceStatus>(
    SOURCES.map((s) => [
      s.id,
      {
        id: s.id,
        name: s.name,
        state: settings.disabledSources.includes(s.id) ? 'disabled' : 'waiting',
        count: 0,
        detail: '',
        experimental: Boolean(s.experimental),
        method: '',
      },
    ]),
  );
  let offers: Offer[] = [];
  const hidden = new Set<string>();
  const aggregatePages: AggregatePage[] = [];
  let phase: SearchPhase = 'search';
  let pending: ReturnType<typeof setTimeout> | null = null;

  const timings: { firstOffer: number | null; firstSame: number | null; done: number | null } = { firstOffer: null, firstSame: null, done: null };
  const ranked = (): ScoredOffer[] => rankOffers(scoreOffers(reference, offers.filter((o) => !hidden.has(o.id)), scoreOptions()));
  const emit = () => {
    if (signal.aborted) return;
    const results = ranked();
    const elapsed = Date.now() - startedAt;
    if (results.length && timings.firstOffer === null) timings.firstOffer = elapsed;
    if (timings.firstSame === null && results.some((r) => r.match.band === 'same')) timings.firstSame = elapsed;
    if (phase === 'done') timings.done = elapsed;
    onUpdate({
      request,
      reference,
      queries,
      results,
      sources: [...statuses.values()],
      aggregatePages: [...aggregatePages],
      phase,
      startedAt,
      timings: { ...timings },
    });
  };
  const emitSoon = () => {
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      emit();
    }, 150);
  };
  const add = (list: readonly Offer[]) => {
    offers = dedupeOffers([...offers, ...list]);
    emitSoon();
  };
  const update = (id: string, change: (o: Offer) => Offer) => {
    offers = offers.map((o) => (o.id === id ? change(o) : o));
    emitSoon();
  };
  const setStatus = (id: string, patch: Partial<SourceStatus>) => {
    const current = statuses.get(id);
    if (current) statuses.set(id, { ...current, ...patch });
    emitSoon();
  };

  emit();

  // 1. Sources.
  const active = SOURCES.filter((s) => !settings.disabledSources.includes(s.id));
  await Promise.all(
    active.map(async (source) => {
      setStatus(source.id, { state: 'running' });
      let count = 0;
      let blocked = false;
      let parsedAny = false;
      let method = 'none';
      const notes = new Set<string>();
      const mine: Offer[] = [];
      for (const query of queriesFor(source, queries, settings.queriesPerSource)) {
        if (signal.aborted) return;
        // A wider query only when the first ones found too little: fewer requests, fewer far results.
        if (mine.length && enoughFound(reference, mine, query.kind === 'code')) continue;
        const url = source.searchUrl(query.text);
        const res = await fetchHtml(url, { sourceId: source.id, purpose: 'search', renderInTab: source.renderInTab, signal });
        if (res.blocked || !res.ok) {
          blocked ||= res.blocked;
          notes.add(res.error ?? `HTTP ${res.status}`);
          continue;
        }
        const parsed = source.parseSearch(parseDoc(res.html), res.finalUrl);
        noteParse(url, parsed.offers.length, parsed.method);
        parsedAny = true;
        if (parsed.method !== 'none') method = parsed.method;
        notes.add(`${parsed.method} · ${res.via}`);
        count += parsed.offers.length;
        mine.push(...parsed.offers);
        add(parsed.offers);
      }
      const state: SourceState = count ? 'ok' : blocked ? 'blocked' : parsedAny ? 'empty' : notes.size ? 'error' : 'empty';
      setStatus(source.id, { state, count, detail: [...notes].join(' | '), method: parsedAny ? method : '' });
    }),
  );
  if (signal.aborted) return;

  // 2. Aggregator product pages → one offer per seller, matched to the searched product by the aggregator.
  phase = 'expand';
  emit();
  const aggregates = scoreOffers(reference, offers, scoreOptions())
    .filter((s) => s.offer.sellerCount !== null && (s.match.band === 'same' || s.match.band === 'near'))
    .filter((s) => sourceById(s.offer.sourceId)?.parseProductPage)
    .sort((a, b) => b.match.score - a.match.score || (b.offer.sellerCount ?? 0) - (a.offer.sellerCount ?? 0))
    .slice(0, settings.expandAggregates);
  await Promise.all(
    aggregates.map(async ({ offer, match }) => {
      const source = sourceById(offer.sourceId);
      if (!source?.parseProductPage) return;
      const res = await fetchHtml(offer.url, { sourceId: source.id, purpose: 'product', renderInTab: source.renderInTab, signal });
      if (!res.ok || res.blocked) return;
      const parsed = source.parseProductPage(parseDoc(res.html), res.finalUrl);
      noteParse(offer.url, parsed.offers.length, parsed.method);
      if (!parsed.offers.length) return;
      hidden.add(offer.id);
      aggregatePages.push({ title: `${source.name}: ${offer.title}`, url: offer.url, sellerCount: offer.sellerCount });
      const confirmed = match.sameProduct ? source.name : null;
      add(parsed.offers.map((o) => ({ ...o, listing: { ...o.listing, groupConfirmed: confirmed } })));
    }),
  );
  if (signal.aborted) return;

  // 3. Image fingerprints (no AI): same photo and product color.
  phase = 'images';
  emit();
  if (request.imageUrl) {
    const fp = await imageFingerprint(request.imageUrl);
    if (fp) {
      referenceListing = { ...referenceListing, imageHash: fp.hash, imageColor: fp.color };
      reference = extractIdentity(referenceListing);
    }
  }
  const forImages = ranked()
    .filter((s) => s.offer.imageUrl && s.match.band !== 'unrelated' && !s.offer.listing.imageHash)
    .slice(0, IMAGE_LIMIT);
  await inBatches(forImages, IMAGES_AT_ONCE, async ({ offer }) => {
    if (signal.aborted || !offer.imageUrl) return;
    const fp = await imageFingerprint(offer.imageUrl);
    if (fp) update(offer.id, (o) => ({ ...o, listing: { ...o.listing, imageHash: fp.hash, imageColor: fp.color } }));
  });
  if (signal.aborted) return;

  // 4. Store product pages for the best offers (aggregator seller rows follow their redirect).
  phase = 'verify';
  emit();
  const toVerify = ranked()
    // Aggregator cards without a store link (Cimri links its own search page) have nothing to verify.
    .filter((s) => s.offer.sellerCount === null && !s.offer.verified && !isAggregatorPage(s.offer))
    .filter((s) => s.match.band === 'same' || s.match.band === 'near')
    .slice(0, settings.verifyTop);
  await Promise.all(
    toVerify.map(async ({ offer }) => {
      const res = await fetchHtml(offer.url, { sourceId: offer.sourceId, purpose: 'verify', signal });
      if (!res.ok || res.blocked) return;
      // An aggregator redirect that did not leave the aggregator shows its own page (lowest price of all sellers).
      const origin = sourceById(offer.sourceId)?.origin;
      if (offer.sourceKind === 'aggregator' && origin && new URL(res.finalUrl).host === new URL(origin).host) return;
      const page = readProductFromDocument(parseDoc(res.html), res.finalUrl);
      noteParse(offer.url, page ? 1 : 0, page ? 'product-page' : 'none');
      if (!page) return;
      // A page that shows another product (redirect, default variant) must not overwrite the offer.
      if (!compareIdentities(extractIdentity(offer.listing), extractIdentity(page.listing)).sameProduct) return;
      update(offer.id, (o) => withPageData(o, page));
    }),
  );
  if (signal.aborted) return;

  phase = 'done';
  if (pending) clearTimeout(pending);
  pending = null;
  emit();
}

function isAggregatorPage(offer: Offer): boolean {
  const origin = sourceById(offer.sourceId)?.origin;
  return offer.sourceKind === 'aggregator' && Boolean(origin) && offer.url.startsWith(`${origin}/arama`);
}

/**
 * Fills an offer with what its own product page says (live price, stock, color, codes, breadcrumb).
 * When the listing title does not state the warranty but the store page does, the store's title is
 * used for matching so the warranty is known.
 */
function withPageData(offer: Offer, page: NonNullable<ReturnType<typeof readProductFromDocument>>): Offer {
  const l = page.listing;
  const price = page.price ?? offer.price;
  const pageTellsWarranty = extractIdentity(offer.listing).warranty === 'unknown' && extractIdentity(l).warranty !== 'unknown';
  return {
    ...offer,
    price,
    inStock: page.inStock ?? offer.inStock,
    imageUrl: offer.imageUrl ?? page.image,
    verified: page.price !== null,
    listing: {
      ...offer.listing,
      title: pageTellsWarranty ? l.title : offer.listing.title,
      price,
      brand: offer.listing.brand ?? l.brand ?? null,
      color: offer.listing.color ?? l.color ?? null,
      gtin: offer.listing.gtin ?? l.gtin ?? null,
      mpn: offer.listing.mpn ?? l.mpn ?? null,
      category: offer.listing.category ?? l.category ?? null,
      condition: offer.listing.condition ?? l.condition,
    },
  };
}
