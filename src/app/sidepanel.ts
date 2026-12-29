import {
  LAST_SNAPSHOT_KEY,
  PENDING_SEARCH_KEY,
  type Message,
  type PendingSearch,
  type ReadProductResponse,
} from '../services/messages.ts';
import { feedbackKey, modelRows, namesAProduct, quotable, rankOffers, scoreOffers, type ScoreOptions, type ModelRow, type ScoredOffer, type SearchRequest, type SearchSnapshot } from '../domain/index.ts';
import { installmentText } from '../domain/installments.ts';
import type { CheckResult } from '../services/messages.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import { cleanAppearance, DEFAULT_APPEARANCE, loadAppearance, saveAppearance, type Appearance } from '../data/appearance.ts';
import { DEFAULT_SETTINGS, loadSettings, membershipPrograms, saveSettings, type Settings } from '../data/settings.ts';
import {
  brokenSources,
  healthOf,
  loadBasket,
  loadFeedback,
  loadHealth,
  loadHistory,
  loadTracked,
  putBack,
  recordHealth,
  recordHistory,
  removeFeedback,
  updateBasket,
  saveFeedback,
  updateTracked,
  type BasketItem,
  type FeedbackRecord,
  type PricePoint,
  type TrackedItem,
} from '../data/store.ts';
import { applyOffers, bestOf, offersToKeep, storeOf } from '../data/watch.ts';
import { renderBasket, renderCompare, renderTracked, type TrackedActions } from '../ui/lists.ts';
import { SOURCES } from '../sources/registry.ts';
import { CAPTURE_DIR, saveCaptures } from '../services/diagnostics.ts';
import { h } from '../ui/dom.ts';
import { fetchHtml } from '../services/fetcher.ts';
import { groundOnPage } from '../kit/ui/ground-dom.js';
import { openFrom } from '../kit/ui/reveal-dom.js';
import { lastLook, recall, remember, wear } from '../ui/appearance.ts';
import { icon, type IconName } from '../ui/icons.ts';
import { runSearch } from '../services/search.ts';
import { DEFAULT_FILTERS, emptyText, filterResults, listed, type Filters } from '../ui/filters.ts';
import { button, closeGap, light, notice, say, still, worker } from '../ui/parts.ts';
import { renderSettings } from '../ui/settings.ts';
import {
  renderFilters,
  renderHero,
  renderProgress,
  renderReference,
  renderModels,
  renderResults,
  renderSkeleton,
  renderWelcome,
  resetCards,
  type CardActions,
  type Verdict,
} from '../ui/view.ts';

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing in sidepanel.html`);
  return el as T;
};

const els = {
  form: byId<HTMLFormElement>('search-form'),
  input: byId<HTMLInputElement>('q'),
  fromPage: byId<HTMLButtonElement>('from-page'),
  message: byId('message'),
  welcome: byId('welcome'),
  reference: byId('reference'),
  progress: byId('progress'),
  hero: byId('hero'),
  filters: byId('filters'),
  results: byId('results'),
  content: byId('content'),
  views: byId('views'),
  openTracked: byId<HTMLButtonElement>('open-tracked'),
  openBasket: byId<HTMLButtonElement>('open-basket'),
  openSettings: byId<HTMLButtonElement>('open-settings'),
  undos: byId('undos'),
  compareBar: byId('compare-bar'),
};

let settings: Settings = DEFAULT_SETTINGS;
let snapshot: SearchSnapshot | null = null;
let filters: Filters = DEFAULT_FILTERS;
let controller: AbortController | null = null;
let feedback: FeedbackRecord[] = [];
let tracked: TrackedItem[] = [];
let basket: BasketItem[] = [];
let history: PricePoint[] = [];
let broken: string[] = [];
let trackedStatus: HTMLElement | null = null;
const compared = new Map<string, ScoredOffer>();
type View = 'search' | 'tracked' | 'basket' | 'compare' | 'settings';
let view: View = 'search';
/** Where Ayarlar was opened from: its button, pressed again, goes back there. */
let beforeSettings: View = 'search';
/** When Takip was last looked at, before this visit to it. */
let trackedSeen: number | null = null;
const TRACKED_SEEN_KEY = 'tracked-seen';
let look: Appearance = lastLook();
/** Searches already written to the price history and the source health log. */
const recorded = new Set<number>();
/** The models list a tapped row came from, so "Modellere Dön" shows it again without searching. */
let keptModels: SearchSnapshot | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

els.input.before(icon('search'));
els.fromPage.append(icon('target'), h('span', {}, 'Bu Sayfadaki Ürünü Ara'));

const ground = groundOnPage(byId<HTMLCanvasElement>('ground'), look.ground);

/** `from` is the control in this panel that asked; without one, or with motion off, the look changes at once. */
function dress(next: Appearance, from?: Element): void {
  look = next;
  const change = () => {
    wear(look);
    ground.update(look.ground);
  };
  if (from && !still() && 'startViewTransition' in document) openFrom(from, change);
  else change();
}

/** What the panel answers to a request it could not simply carry out. What was done is said over the foot (`say`). */
function showMessage(text: string, tone: 'error' | null = null): void {
  const said = notice(text, tone);
  // `#message` is the live region, there before its words are; only an error speaks for itself, and at once.
  if (!tone) said.firstElementChild!.removeAttribute('role');
  els.message.replaceChildren(...(text ? [said] : []));
}

/** The key that took an item off may still be down, and the focus has gone on to the next one. */
let spent = false;

/** Takes an item off a stored list, and offers it back as it was stored, where it was. */
async function takeOut<T extends { readonly id: string }>(
  update: (change: (list: T[]) => T[]) => Promise<T[]>,
  id: string,
  text: string,
  shown: (list: T[]) => void,
): Promise<void> {
  let removed: T | undefined;
  let at = 0;
  spent = true;
  shown(
    await update((list) => {
      at = list.findIndex((x) => x.id === id);
      removed = list[at];
      return list.filter((x) => x.id !== id);
    }),
  );
  const item = removed;
  if (item) say(els.undos, text, async () => shown(await update((list) => putBack(list, item, at))), `${text} ${id}`);
}

function showTracked(list: TrackedItem[]): void {
  tracked = list;
  updateHeaderCounts();
  if (view === 'tracked') closeGap(els.views, list, () => view === 'tracked' && showView('tracked'));
  render();
}

function showBasket(list: BasketItem[]): void {
  basket = list;
  updateHeaderCounts();
  if (view === 'basket') closeGap(els.views, list, () => view === 'basket' && showView('basket'));
  render();
}

function showResultsArea(visible: boolean): void {
  els.welcome.hidden = visible;
  for (const el of [els.reference, els.progress, els.hero, els.filters, els.results]) el.hidden = !visible;
}

const refKey = (): string => (snapshot ? feedbackKey(snapshot.reference.title) : '');

/** Memberships, accepted differences and the owner's verdicts, for every scoring. */
function scoreOptions(): ScoreOptions {
  return { memberships: membershipPrograms(settings.memberships), match: settings.accept, feedback };
}

/** Scores the current results again (after a verdict or a settings change) without searching. */
function rescore(): void {
  if (!snapshot) return;
  snapshot = { ...snapshot, results: rankOffers(scoreOffers(snapshot.reference, snapshot.results.map((r) => r.offer), scoreOptions())) };
}

const cardActions: CardActions = {
  verdictOf: (s) => feedback.find((f) => f.ref === refKey() && f.cand === feedbackKey(s.offer.title))?.verdict ?? null,
  onVerdict: (s, verdict) => void setVerdict(s, verdict),
  isCompared: (id) => compared.has(id),
  onCompare: (s, on) => {
    if (on && compared.size >= 4) {
      say(els.undos, 'En çok 4 ürün karşılaştırılabilir.');
      render();
      return;
    }
    if (on) compared.set(s.offer.id, s);
    else compared.delete(s.offer.id);
    render();
  },
};

async function setVerdict(s: ScoredOffer, verdict: Verdict | null): Promise<void> {
  if (!snapshot) return;
  const ref = refKey();
  const cand = feedbackKey(s.offer.title);
  feedback = verdict
    ? await saveFeedback({
        ref,
        cand,
        verdict,
        refTitle: snapshot.reference.title,
        candTitle: s.offer.title,
        candUrl: s.offer.url,
        candSource: s.offer.sourceName,
        candPrice: s.offer.price,
        at: Date.now(),
      })
    : await removeFeedback(ref, cand);
  rescore();
  say(els.undos, verdict ? `Kaydedildi: "${verdict === 'same' ? 'aynı ürün' : 'farklı ürün'}". Bu çift bundan sonra hep böyle sayılır.` : 'Düzeltme kaldırıldı.');
  render();
}

function updateHeaderCounts(): void {
  const show = (el: HTMLElement, ic: IconName, name: string, count: number) => {
    el.replaceChildren(icon(ic), ...(count ? [h('span', { class: 'k-badge' }, count)] : []));
    el.title = name;
    el.setAttribute('aria-label', count ? `${name}: ${count} ürün` : name);
  };
  show(els.openTracked, 'bell', 'Takip ettiklerim', tracked.length);
  show(els.openBasket, 'cart', 'Sepetim', basket.reduce((n, b) => n + b.quantity, 0));
  show(els.openSettings, 'sliders', 'Ayarlar', 0);
}

function showView(next: View): void {
  const moved = next !== view;
  if (moved && next === 'settings') beforeSettings = view;
  if (moved && next === 'tracked') trackedSeen = Number(recall(TRACKED_SEEN_KEY)) || null;
  view = next;
  const other = next !== 'search';
  els.content.hidden = other;
  els.views.hidden = !other;
  els.compareBar.hidden = true;
  for (const [el, of] of [[els.openTracked, 'tracked'], [els.openBasket, 'basket'], [els.openSettings, 'settings']] as const) el.setAttribute('aria-pressed', String(next === of));
  if (next === 'tracked') {
    renderTracked(els.views, tracked, trackedActions, trackedStatus, trackedSeen);
    // The newest price drawn, not the clock: a check running now stores its points later, stamped with when it began.
    const drawn = tracked.flatMap((t) => t.history.at(-1)?.at ?? []);
    remember(TRACKED_SEEN_KEY, String(drawn.length ? Math.max(...drawn) : Date.now()));
  } else if (next === 'basket') {
    renderBasket(els.views, basket, basketActions);
  } else if (next === 'compare') {
    renderCompare(els.views, [...compared.values()], () => showView('search'));
  } else if (next === 'settings') {
    renderSettings(els.views, { settings, look, sources: SOURCES, verdicts: feedback.length, folder: CAPTURE_DIR }, settingsActions);
  } else render();
  if (moved) window.scrollTo({ top: 0 });
}

const settingsActions = {
  onBack: () => showView('search'),
  onChange: async (next: Settings) => {
    settings = next;
    rescore();
    await saveSettings(settings);
  },
  onLook: (chosen: Partial<Appearance>, from?: Element) => {
    dress({ ...look, ...chosen }, from);
    void saveAppearance(chosen);
  },
  onCapture: async () => {
    const r = await saveCaptures(snapshot?.request.listing.title ?? null);
    return `Kaydedildi: İndirilenler/${r.folder} (${r.files} dosya).`;
  },
  onExport: downloadFeedback,
  onBench: () => void chrome.tabs.create({ url: chrome.runtime.getURL('bench.html') }),
};

const trackedActions: TrackedActions = {
  onBack: () => showView('search'),
  onSearch: (item: TrackedItem) => {
    void search({ listing: item.request.listing, imageUrl: item.request.imageUrl ?? null, pageUrl: item.request.pageUrl ?? null });
  },
  onRemove: (item: TrackedItem) => takeOut(updateTracked, item.id, 'Takipten çıkarıldı.', showTracked),
  onChange: async (id, choices) => {
    tracked = await updateTracked((list) => list.map((t) => (t.id === id ? { ...t, ...choices } : t)));
  },
  checkNow: worker('k-button k-dense', 'Şimdi Kontrol Et', async () => {
    trackedStatus = notice('Kontrol ediliyor…');
    showView('tracked');
    const message: Message = { type: 'check-tracked-now' };
    const r = (await chrome.runtime.sendMessage(message)) as CheckResult | undefined;
    tracked = await loadTracked();
    trackedStatus = !r ? notice('Kontrol yapılamadı.', 'error') : r.failed ? notice(r.notes.join(' · '), 'error') : notice(`${r.checked} ürün kontrol edildi. ${r.notes.length ? r.notes.join(' · ') : 'Değişiklik yok.'}`);
    updateHeaderCounts();
    if (view === 'tracked') showView('tracked');
    return Boolean(r && !r.failed);
  }, 'refresh'),
};

const basketActions = {
  onBack: () => showView('search'),
  onQuantity: async (item: BasketItem, quantity: number) => {
    showBasket(await updateBasket((list) => list.map((b) => (b.id === item.id ? { ...b, quantity } : b))));
  },
  onRemove: (item: BasketItem) => takeOut(updateBasket, item.id, 'Sepetten çıkarıldı.', showBasket),
  onSearch: (item: BasketItem) => {
    void search({ listing: item.request.listing, imageUrl: item.request.imageUrl ?? null, pageUrl: item.request.pageUrl ?? null });
  },
};

function currentRequest() {
  const r = snapshot?.request;
  return { listing: r?.listing ?? { title: '' }, imageUrl: r?.imageUrl ?? null, pageUrl: r?.pageUrl ?? null };
}

async function toggleTrack(): Promise<void> {
  if (!snapshot) return;
  const key = refKey();
  if (tracked.some((t) => t.id === key)) {
    await takeOut(updateTracked, key, 'Takipten çıkarıldı.', showTracked);
  } else {
    const offers = offersToKeep(snapshot.results);
    const { best, store } = bestOf(offers);
    const now = Date.now();
    const added: TrackedItem = {
      id: key,
      title: snapshot.reference.title,
      request: currentRequest(),
      offers,
      best,
      bestStore: store,
      target: null,
      notifyDrop: true,
      notifyStock: true,
      notifyStore: false,
      history: history.length ? [...history] : best !== null && store ? [{ at: now, best, store }] : [],
      createdAt: now,
      lastLight: now,
      lastFull: now,
      lastNote: null,
    };
    // Another window may have tracked it meanwhile: its item and choices stand.
    tracked = await updateTracked((list) => (list.some((t) => t.id === key) ? list : [...list, added]));
    say(els.undos, 'Takibe alındı. Hedef fiyatı "Takip ettiklerim" ekranında yazabilirsin.');
  }
  updateHeaderCounts();
  render();
}

async function toggleBasket(): Promise<void> {
  if (!snapshot) return;
  const key = refKey();
  if (basket.some((b) => b.id === key)) return takeOut(updateBasket, key, 'Sepetten çıkarıldı.', showBasket);
  const added: BasketItem = { id: key, title: snapshot.reference.title, quantity: 1, request: currentRequest(), offers: offersToKeep(snapshot.results) };
  showBasket(await updateBasket((list) => (list.some((b) => b.id === key) ? list : [...list, added])));
  say(els.undos, 'Sepete eklendi. En ucuz mağaza dağılımı "Sepetim" ekranında.');
}

/** Once per finished search: price history, source health, and fresh prices for tracked and basket items. */
async function recordFinished(s: SearchSnapshot): Promise<void> {
  if (recorded.has(s.startedAt)) return;
  recorded.add(s.startedAt);
  const key = feedbackKey(s.reference.title);
  // Typed text is no product: it has no price to remember, no tracked item to update.
  if (s.request.models) {
    if (s.sources.filter((x) => x.count > 0).length >= 2) broken = brokenSources(await recordHealth(healthOf(s)));
    return;
  }
  // The price the hero quotes, and only the item's own: a listing that leaves out its colour is not its best price.
  const best = quotable(s.results).find((r) => r.match.band === 'same');
  if (best?.netPrice) history = await recordHistory(key, { at: s.startedAt, best: best.netPrice, store: storeOf(best.offer) });
  // A reader is only suspect when other sources found something in the same search.
  if (s.sources.filter((x) => x.count > 0).length >= 2) broken = brokenSources(await recordHealth(healthOf(s)));
  const offers = offersToKeep(s.results);
  if (tracked.some((t) => t.id === key) && offers.length) {
    tracked = await updateTracked((list) => list.map((t) => (t.id === key ? applyOffers(t, offers, Date.now(), 'full').item : t)));
  }
  if (basket.some((b) => b.id === key) && offers.length) {
    basket = await updateBasket((list) => list.map((b) => (b.id === key ? { ...b, offers } : b)));
  }
  render();
}

function render(): void {
  if (!snapshot) return;
  if (view !== 'search') return;
  showResultsArea(true);
  renderReference(els.reference, snapshot, keptModels && !snapshot.request.models ? backToModels : null);
  renderProgress(els.progress, snapshot, { broken, onCapture: () => void captureNow() });
  if (snapshot.request.models) {
    els.hero.hidden = true;
    els.filters.hidden = true;
    const s = snapshot;
    const partial = s.phase !== 'done' || incomplete.has(s);
    renderModels(els.results, s, s.models ?? (s.phase !== 'done' ? liveModels(s) : []), partial, (row) => {
      const offer = row.representative.offer;
      els.input.value = offer.title;
      void search({ listing: offer.listing, imageUrl: offer.imageUrl, pageUrl: offer.url }, settle(s));
    });
    els.compareBar.hidden = true;
    return;
  }
  const visible = filterResults(snapshot.results, filters);
  const best = quotable(visible)[0];
  renderHero(els.hero, visible, snapshot.phase === 'done', {
    history,
    installment: installmentText(snapshot.reference.category, best?.netPrice ?? null, snapshot.reference.condition === 'refurbished'),
    tracked: tracked.some((t) => t.id === refKey()),
    inBasket: basket.some((b) => b.id === refKey()),
    onTrack: () => void toggleTrack(),
    onBasket: () => void toggleBasket(),
  });
  renderResults(els.results, visible, snapshot.phase === 'done', {
    empty: emptyText(snapshot.results, snapshot.sources),
    filtered: snapshot.results.some(listed),
    memberships: settings.memberships,
    onMore: render,
    actions: cardActions,
  });
  renderCompareBar();
}

const PARTIAL_EVERY_MS = 400;
let liveRows: { key: string; at: number; rows: ModelRow[] } | null = null;

/**
 * The models found so far, for a search that still runs: worked out again only when another source finished
 * or found something new, and not more often than every 400 ms (the final rows come with the finished search).
 */
function liveModels(s: SearchSnapshot): ModelRow[] {
  const key = `${s.sources.filter((x) => x.state !== 'waiting' && x.state !== 'running').length}|${s.results.length}`;
  const now = Date.now();
  if (liveRows && (liveRows.key === key || now - liveRows.at < PARTIAL_EVERY_MS)) return liveRows.rows;
  liveRows = { key, at: now, rows: modelRows(s.reference, s.results) };
  return liveRows.rows;
}

/** Snapshots shown as finished though their search stopped early: their model list is what was found. */
const incomplete = new WeakSet<SearchSnapshot>();

/** An unfinished search as a finished one: nothing runs, and the sources that had not answered were not reached. */
function settle(s: SearchSnapshot): SearchSnapshot {
  if (s.phase === 'done') return s;
  const out: SearchSnapshot = {
    ...s,
    phase: 'done',
    sources: s.sources.map((x) => (x.state === 'running' ? { ...x, state: 'waiting' } : x)),
    ...(s.request.models ? { models: modelRows(s.reference, s.results) } : {}),
  };
  incomplete.add(out);
  recorded.add(s.startedAt);
  return out;
}

/** Shows the models list again, as it was before a row was tapped; the model's search stops. */
function backToModels(): void {
  if (!keptModels) return;
  controller?.abort();
  snapshot = keptModels;
  keptModels = null;
  compared.clear();
  showMessage('');
  els.input.value = snapshot.request.listing.title;
  delete els.results.dataset['signature'];
  render();
  persist();
}

function renderCompareBar(): void {
  els.compareBar.hidden = compared.size < 2;
  if (compared.size < 2) return;
  els.compareBar.replaceChildren(
    button('k-button k-primary', `${compared.size} Ürünü Karşılaştır`, () => showView('compare'), 'columns'),
    button('k-button', 'Temizle', () => {
      compared.clear();
      render();
    }),
  );
}

async function captureNow(): Promise<void> {
  showMessage('Tanılama kaydı alınıyor…');
  const r = await saveCaptures(snapshot?.request.listing.title ?? null);
  showMessage(`Kaydedildi: İndirilenler/${r.folder} (${r.files} dosya). Klasörü bana gönderirsen okuyucuyu düzeltirim.`);
}

/** Keeps the last search for this browser session, so a reopened panel shows it instead of searching again. */
function persist(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (snapshot) void chrome.storage.session.set({ [LAST_SNAPSHOT_KEY]: snapshot }).catch(() => undefined);
  }, 800);
}

async function search(request: SearchRequest, from: SearchSnapshot | null = null): Promise<void> {
  keptModels = from;
  controller?.abort();
  const { signal } = (controller = new AbortController());
  snapshot = null;
  liveRows = null;
  compared.clear();
  showView('search');
  window.scrollTo({ top: 0 });
  resetCards();
  const prices = await loadHistory(feedbackKey(request.listing.title));
  if (signal.aborted) return;
  history = prices;
  showMessage('');
  els.input.value = request.listing.title;
  showResultsArea(true);
  els.hero.hidden = true;
  renderSkeleton(els.results);
  try {
    await runSearch(
      request,
      settings,
      (s) => {
        snapshot = s;
        render();
        persist();
        if (s.phase === 'done') void recordFinished(s);
      },
      signal,
      scoreOptions,
    );
  } catch {
    showMessage('Arama tamamlanamadı. Biraz sonra tekrar ara.', 'error');
  }
}

async function searchText(value: string): Promise<void> {
  const text = value.trim();
  if (!text) return;
  if (/^https?:\/\//i.test(text)) {
    await searchLink(text);
    return;
  }
  if (!namesAProduct(text)) {
    showMessage('Daha belirgin yaz: ürünün türünü ("buharlı temizleyici") ya da markasını ve modelini ("Karcher SC 3").');
    return;
  }
  await search({ listing: { title: text }, models: true });
}

async function searchLink(url: string): Promise<void> {
  showMessage('Link açılıyor…');
  const res = await fetchHtml(url, { sourceId: 'link', purpose: 'link' });
  if (!res.ok || res.blocked) {
    showMessage('Bu sayfa açılamadı. Ürünün adını yazıp arayabilirsin.', 'error');
    return;
  }
  const product = readProductFromDocument(new DOMParser().parseFromString(res.html, 'text/html'), res.finalUrl);
  if (!product) {
    showMessage('Bu linkte ürün bilgisi bulunamadı. Ürünün adını yazarak dene.', 'error');
    return;
  }
  await search({ listing: product.listing, imageUrl: product.image, pageUrl: res.finalUrl });
}

/** Reads the open tab; searches it when it is a product page, otherwise waits for the owner. */
async function searchActivePage(quiet: boolean): Promise<void> {
  const message: Message = { type: 'read-active-product' };
  const r = (await chrome.runtime.sendMessage(message)) as ReadProductResponse | undefined;
  if (r?.listing) {
    await search({ listing: r.listing, imageUrl: r.imageUrl, pageUrl: r.pageUrl });
    return;
  }
  const said = 'Bu sayfada bir ürün bulamadım. Ürünün adını ya da linkini yazıp ara.';
  if (quiet && !snapshot) {
    showResultsArea(false);
    renderWelcome(els.welcome, said);
  } else {
    showMessage(said, quiet ? null : 'error');
  }
  els.input.focus();
}

async function takePending(): Promise<boolean> {
  const stored = (await chrome.storage.session.get(PENDING_SEARCH_KEY))[PENDING_SEARCH_KEY] as PendingSearch | undefined;
  if (!stored) return false;
  await chrome.storage.session.remove(PENDING_SEARCH_KEY);
  if (Date.now() - stored.createdAt > 2 * 60_000) return false;
  if (stored.kind === 'active-tab') await searchActivePage(true);
  // A wish with no link sends only its name: typed text, as in the search box.
  else if (!stored.pageUrl) {
    els.input.value = stored.listing.title;
    await searchText(stored.listing.title);
  } else await search({ listing: stored.listing, imageUrl: stored.imageUrl, pageUrl: stored.pageUrl });
  return true;
}

async function restoreLast(): Promise<boolean> {
  const stored = (await chrome.storage.session.get(LAST_SNAPSHOT_KEY))[LAST_SNAPSHOT_KEY] as SearchSnapshot | undefined;
  if (!stored?.reference) return false;
  // An unfinished search is shown as finished: nothing runs, and its sources were not reached.
  const unfinished = stored.phase !== 'done';
  snapshot = stored;
  els.input.value = stored.request.listing.title;
  history = await loadHistory(feedbackKey(stored.reference.title));
  recorded.add(stored.startedAt);
  rescore();
  if (snapshot) snapshot = settle(snapshot);
  render();
  if (unfinished) showMessage('Önceki arama yarıda kalmıştı. Yenilemek için tekrar ara.');
  return true;
}

/**
 * The owner's verdicts as a test file in the benchmark's pair format (npm run bench -- <file>): "aynı"
 * pairs are positives, "farklı" pairs negatives.
 */
async function downloadFeedback(): Promise<string> {
  const pair = (f: FeedbackRecord) => ['sahip', f.refTitle, null, f.candTitle, f.candPrice, null];
  const data = {
    source: `gital uygun fiyat düzeltmeleri, ${new Date().toISOString().slice(0, 10)}`,
    fields: ['kategori', 'aranan başlık', 'aranan fiyat', 'aday başlık', 'aday fiyat', 'aday marka alanı'],
    positives: feedback.filter((f) => f.verdict === 'same').map(pair),
    negatives: feedback.filter((f) => f.verdict === 'different').map(pair),
  };
  const url = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 1))}`;
  await chrome.downloads.download({ url, filename: `${CAPTURE_DIR}/duzeltmeler-${Date.now()}.json`, saveAs: false });
  return `Düzeltmeler İndirilenler/${CAPTURE_DIR} klasörüne kaydedildi.`;
}

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  void searchText(els.input.value);
});
els.fromPage.addEventListener('click', () => void searchActivePage(false));
els.openTracked.addEventListener('click', () => {
  void loadTracked().then((t) => {
    tracked = t;
    showView(view === 'tracked' ? 'search' : 'tracked');
  });
});
els.openBasket.addEventListener('click', () => {
  void loadBasket().then((b) => {
    basket = b;
    showView(view === 'basket' ? 'search' : 'basket');
  });
});
els.openSettings.addEventListener('click', () => {
  if (view === 'settings') return showView(beforeSettings);
  // Another window may have changed them, and this form saves the whole object.
  void loadSettings().then((stored) => {
    settings = stored;
    rescore();
    showView('settings');
  });
});
// A pressed button answers from where it was touched: the ground for a main one, a light in the button for any other.
document.addEventListener('pointerdown', (e) => {
  const pressed = (e.target as Element).closest<HTMLElement>('.k-button');
  if (!pressed) return;
  if (pressed.matches('.k-primary')) {
    const { width, height } = pressed.getBoundingClientRect();
    ground.press(e.clientX, e.clientY, Math.min(width, height) / 2);
  } else if (!still()) light(pressed, e.clientX, e.clientY);
});
document.addEventListener('keydown', (e) => {
  if (!e.repeat) spent = false;
  else if (spent && e.key === 'Enter') e.preventDefault();
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z') return;
  // A text field takes back its own typing.
  if ((e.target as Element).closest('input:not([type="checkbox"])')) return;
  const newest = [...els.undos.querySelectorAll<HTMLElement>('.k-undo:not([data-leaving]) > button')].at(-1);
  if (!newest) return;
  e.preventDefault();
  newest.click();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[PENDING_SEARCH_KEY]?.newValue) void takePending();
  if (area !== 'local' || !changes['appearance']) return;
  // Another panel's choice: worn, never written back. This panel's own is on the page already.
  const next = cleanAppearance(changes['appearance'].newValue);
  if (JSON.stringify(next) === JSON.stringify(look)) return;
  dress(next);
  if (view === 'settings') showView('settings');
});

void (async () => {
  updateHeaderCounts();
  dress(await loadAppearance().catch(() => DEFAULT_APPEARANCE));
  settings = await loadSettings();
  [feedback, tracked, basket] = await Promise.all([loadFeedback(), loadTracked(), loadBasket()]);
  broken = brokenSources(await loadHealth());
  updateHeaderCounts();
  renderFilters(els.filters, filters, (f) => {
    filters = f;
    render();
  });
  // Opening the panel never starts a search by itself: only the icon, the page button or the owner do.
  if (await takePending()) return;
  if (await restoreLast()) return;
  showResultsArea(false);
  renderWelcome(els.welcome, null);
})();

