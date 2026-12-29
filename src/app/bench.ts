// Test mode: searches a list of products one after another, slowly, and saves every page fetched along with
// the engine's results, so the matching can be measured and rebuilt offline from the owner's own browser
// (the bot-protected stores cannot be reached any other way). GET only, through `fetchHtml`.
import type { SearchRequest, SearchSnapshot } from '../domain/index.ts';
import { loadSettings } from '../data/settings.ts';
import { fetchHtml, setFetchRecorder, type FetchLogEntry } from '../services/fetcher.ts';
import { runSearch } from '../services/search.ts';
import { scrubCapture } from '../services/scrub.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import { sourceById } from '../sources/registry.ts';
import { h } from '../ui/dom.ts';

type BenchItem = { readonly id: string; readonly cat?: string } & (
  | { readonly url: string }
  | { readonly source: string; readonly query: string; readonly pick: number }
  | { readonly text: string }
);

interface Probe {
  readonly store: string;
  /** Contains `{q}`. */
  readonly url: string;
  readonly cats?: readonly string[];
}

interface BenchSet {
  readonly id: string;
  readonly items: readonly BenchItem[];
  readonly probes: readonly Probe[];
}

interface Row {
  id: string;
  cat: string | null;
  title: string;
  ok: boolean;
  error: string | null;
  results: number;
  requests: number;
  ms: number;
}

interface RunState {
  setId: string;
  runStamp: string;
  startedAt: string;
  doneIds: string[];
  rows: Row[];
  finished: boolean;
}

const STATE_KEY = 'benchRun';
const FOLDER = 'gital-uygun-fiyat-test';
const PAUSE_MS = 20_000;
const ITEM_TIMEOUT_MS = 180_000;
/** After the abort, how long a search that ignores it (a tab fetch takes no signal) is waited for. */
const GRACE_MS = 10_000;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const els = {
  set: $<HTMLParagraphElement>('set'),
  start: $<HTMLButtonElement>('start'),
  stop: $<HTMLButtonElement>('stop'),
  restart: $<HTMLAnchorElement>('restart'),
  progress: $<HTMLParagraphElement>('progress'),
  log: $<HTMLUListElement>('log'),
};

let benchSet: BenchSet | null = null;
let state: RunState | null = null;
let running = false;
let stopRun: AbortController | null = null;

const stamp = (): string => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const safeName = (id: string): string => id.replace(/[^\w.-]+/g, '_');
const parseDoc = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const labelOf = (item: BenchItem): string => {
  if ('text' in item) return item.text;
  if ('url' in item) return item.url;
  return `${item.source}: ${item.query}`;
};

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  // Without a type Edge saves the blob as .txt.
  return new Blob([await new Response(stream).arrayBuffer()], { type: 'application/gzip' });
}

async function save(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({ url, filename, conflictAction: 'overwrite', saveAs: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

const folderOf = (s: RunState): string => `${FOLDER}/${s.setId}-${s.runStamp}`;

function request(entry: FetchLogEntry): Record<string, unknown> {
  const r = entry.result;
  return {
    at: new Date(entry.at).toISOString(),
    url: entry.url,
    sourceId: entry.sourceId,
    purpose: entry.purpose,
    status: r.status,
    via: r.via,
    blocked: r.blocked,
    error: r.error ?? null,
    ms: Math.round(r.ms),
    // What the engine read from it (set after the fetch, on the same entry): an empty read beside a full page is a broken reader.
    parsed: entry.parsed ?? null,
    method: entry.method ?? null,
    // Pages can carry the owner's session data: never written unscrubbed.
    html: scrubCapture(r.html),
  };
}

function snapshotOf(s: SearchSnapshot | null): Record<string, unknown> | null {
  if (!s) return null;
  return {
    queries: s.queries,
    sources: s.sources,
    phase: s.phase,
    timings: s.timings,
    results: s.results.map((r) => ({
      title: r.offer.title,
      url: r.offer.url,
      sourceId: r.offer.sourceId,
      sourceName: r.offer.sourceName,
      seller: r.offer.seller,
      price: r.offer.price,
      memberPrice: r.offer.memberPrice,
      shipping: r.offer.shipping,
      verified: r.offer.verified,
      netPrice: r.netPrice,
      score: r.match.score,
      group: r.match.band,
      relation: r.match.relation,
      sameProduct: r.match.sameProduct,
      confidence: r.match.confidence,
      reasons: r.match.reasons,
    })),
  };
}

/** The request for an item: a product page read the way the side panel's link search reads it. */
async function requestFor(item: BenchItem): Promise<{ request: SearchRequest | null; error: string | null }> {
  if ('text' in item) return { request: { listing: { title: item.text } }, error: null };
  let url: string;
  if ('url' in item) {
    url = item.url;
  } else {
    const source = sourceById(item.source);
    if (!source) return { request: null, error: `Bilinmeyen kaynak: ${item.source}` };
    const res = await fetchHtml(source.searchUrl(item.query), { sourceId: source.id, purpose: 'search', renderInTab: source.renderInTab });
    if (!res.ok || res.blocked) return { request: null, error: `Arama sayfası açılamadı (${res.error ?? `HTTP ${res.status}`})` };
    const offer = source.parseSearch(parseDoc(res.html), res.finalUrl).offers[item.pick];
    if (!offer) return { request: null, error: `Aramada ${item.pick}. sonuç yok` };
    url = offer.url;
  }
  const res = await fetchHtml(url, { sourceId: 'link', purpose: 'link' });
  if (!res.ok || res.blocked) return { request: null, error: `Link açılamadı (${res.error ?? `HTTP ${res.status}`})` };
  const product = readProductFromDocument(parseDoc(res.html), res.finalUrl);
  if (!product) return { request: null, error: 'Sayfada ürün bilgisi bulunamadı' };
  return { request: { listing: product.listing, imageUrl: product.image, pageUrl: res.finalUrl }, error: null };
}

/** `runSearch` may not return once aborted (a background-tab fetch takes no signal): wait a little, then move on. */
async function searchWithGrace(req: SearchRequest, stop: AbortSignal): Promise<{ snapshot: SearchSnapshot | null; error: string | null }> {
  let latest: SearchSnapshot | null = null;
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  stop.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, ITEM_TIMEOUT_MS);
  let error: string | null = null;
  const work = (async () => {
    try {
      const settings = await loadSettings();
      await runSearch(req, settings, (s) => (latest = s), controller.signal);
    } catch (e) {
      error = errorText(e);
    }
  })();
  const grace = new Promise<void>((resolve) => {
    controller.signal.addEventListener('abort', () => setTimeout(resolve, GRACE_MS), { once: true });
  });
  await Promise.race([work, grace]);
  clearTimeout(timer);
  stop.removeEventListener('abort', abort);
  if (controller.signal.aborted && !stop.aborted && !error) error = 'Zaman aşımı (180 sn): gelenler kaydedildi';
  return { snapshot: latest, error };
}

async function runProbes(item: BenchItem, query: string, stop: AbortSignal): Promise<void> {
  if (!benchSet) return;
  for (const probe of benchSet.probes) {
    if (stop.aborted) return;
    if (probe.cats && !(item.cat !== undefined && probe.cats.includes(item.cat))) continue;
    const url = probe.url.replace('{q}', encodeURIComponent(query));
    let res = await fetchHtml(url, { sourceId: probe.store, purpose: 'search', signal: stop }).catch(() => null);
    if (res?.blocked && !stop.aborted) {
      res = await fetchHtml(url, { sourceId: probe.store, purpose: 'search', renderInTab: true, signal: stop }).catch(() => null);
    }
  }
}

async function writeRun(s: RunState): Promise<void> {
  const body = {
    setId: s.setId,
    extensionVersion: chrome.runtime.getManifest().version,
    startedAt: s.startedAt,
    endedAt: s.finished ? new Date().toISOString() : null,
    items: s.rows,
  };
  await save(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }), `${folderOf(s)}/run.json`);
}

async function runItem(item: BenchItem, s: RunState, stop: AbortSignal): Promise<Row | null> {
  const started = performance.now();
  const entries: FetchLogEntry[] = [];
  setFetchRecorder((e) => entries.push(e));
  let req: SearchRequest | null = null;
  let snapshot: SearchSnapshot | null = null;
  let error: string | null = null;
  try {
    const read = await requestFor(item);
    req = read.request;
    error = read.error;
    if (req) {
      ({ snapshot, error } = await searchWithGrace(req, stop));
    }
    const query = snapshot?.queries[0]?.text ?? req?.listing.title ?? ('text' in item ? item.text : '');
    if (query && !stop.aborted) await runProbes(item, query, stop);
  } catch (e) {
    error = errorText(e);
  } finally {
    setFetchRecorder(null);
  }
  if (stop.aborted) return null;

  const title = snapshot?.reference.title ?? req?.listing.title ?? labelOf(item);
  const row: Row = {
    id: item.id,
    cat: item.cat ?? null,
    title,
    ok: req !== null && error === null,
    error,
    results: snapshot?.results.length ?? 0,
    requests: entries.length,
    ms: Math.round(performance.now() - started),
  };
  const file = {
    item,
    cat: item.cat ?? null,
    request: req,
    listing: req?.listing ?? null,
    error,
    snapshot: snapshotOf(snapshot),
    requests: entries.map(request),
  };
  try {
    await save(await gzip(JSON.stringify(file)), `${folderOf(s)}/${safeName(item.id)}.json.gz`);
  } catch (e) {
    row.ok = false;
    row.error = `Dosya kaydedilemedi: ${errorText(e)}`;
  }
  return row;
}

function logRow(row: Row): void {
  const badge = h('span', { class: 'k-badge', 'data-tone': row.ok ? 'success' : 'error' }, row.ok ? 'tamam' : 'olmadı');
  els.log.prepend(h('li', { class: 'k-row' }, badge, h('span', { class: 'small' }, `${row.title} · ${row.error ?? `${row.results} sonuç`}`)));
  els.log.parentElement!.hidden = false;
}

function clearLog(): void {
  els.log.replaceChildren();
  els.log.parentElement!.hidden = true;
}

const persist = (): Promise<void> => (state ? chrome.storage.local.set({ [STATE_KEY]: state }) : Promise.resolve());

function refresh(): void {
  if (!benchSet) return;
  const resumable = state !== null && !state.finished && state.setId === benchSet.id && state.doneIds.length > 0;
  els.start.replaceChildren(h('span', {}, resumable ? 'Devam Et' : 'Testi Başlat'));
  els.start.disabled = running;
  els.stop.disabled = !running;
  els.restart.hidden = running || !resumable;
}

async function start(): Promise<void> {
  if (!benchSet || running) return;
  const set = benchSet;
  if (!state || state.finished || state.setId !== set.id) {
    state = { setId: set.id, runStamp: stamp(), startedAt: new Date().toISOString(), doneIds: [], rows: [], finished: false };
    clearLog();
  }
  const s = state;
  running = true;
  stopRun = new AbortController();
  const stop = stopRun.signal;
  refresh();
  await persist();

  for (const [i, item] of set.items.entries()) {
    if (stop.aborted) break;
    if (s.doneIds.includes(item.id)) continue;
    els.progress.textContent = `${i + 1} / ${set.items.length} · ${labelOf(item)}`;
    const row = await runItem(item, s, stop);
    if (!row) break;
    s.rows = [...s.rows.filter((r) => r.id !== row.id), row];
    s.doneIds.push(item.id);
    logRow(row);
    await persist();
    await writeRun(s).catch(() => undefined);
    if (i < set.items.length - 1 && !stop.aborted) {
      els.progress.textContent = `${i + 1} / ${set.items.length} · sonraki ürün için bekleniyor…`;
      await sleep(PAUSE_MS, stop);
    }
  }

  const stopped = stop.aborted;
  if (!stopped) {
    s.finished = true;
    await persist();
    await writeRun(s).catch(() => undefined);
  }
  els.progress.textContent = stopped
    ? `Durduruldu · ${s.doneIds.length} / ${set.items.length} tamam`
    : `Bitti · ${s.doneIds.length} / ${set.items.length} · İndirilenler/${folderOf(s)}`;
  running = false;
  stopRun = null;
  refresh();
}

async function init(): Promise<void> {
  try {
    const res = await fetch(chrome.runtime.getURL('bench-set.json'));
    benchSet = (await res.json()) as BenchSet;
  } catch (e) {
    els.set.textContent = `Test listesi okunamadı (bench-set.json): ${errorText(e)}`;
    els.start.parentElement!.hidden = true;
    return;
  }
  els.set.textContent = `${benchSet.id} · ${benchSet.items.length} ürün`;
  const stored = (await chrome.storage.local.get(STATE_KEY))[STATE_KEY] as RunState | undefined;
  if (stored && stored.setId === benchSet.id && !stored.finished) {
    state = stored;
    for (const row of stored.rows) logRow(row);
    els.progress.textContent = `${stored.doneIds.length} / ${benchSet.items.length} tamamlanmıştı`;
  }
  refresh();
}

els.start.addEventListener('click', () => void start());
els.stop.addEventListener('click', () => stopRun?.abort());
els.restart.addEventListener('click', (e) => {
  e.preventDefault();
  if (running) return;
  state = null;
  clearLog();
  els.progress.textContent = '';
  void chrome.storage.local.remove(STATE_KEY);
  refresh();
});
void init();
