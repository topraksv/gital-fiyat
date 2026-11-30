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
import { CARD_PROGRAMS, DEFAULT_SETTINGS, loadSettings, membershipPrograms, saveSettings, type Memberships, type Settings } from '../data/settings.ts';
import {
  brokenSources,
  loadBasket,
  loadFeedback,
  loadHealth,
  loadHistory,
  loadTracked,
  recordHealth,
  recordHistory,
  removeFeedback,
  updateBasket,
  saveFeedback,
  updateTracked,
  type BasketItem,
  type FeedbackRecord,
  type HealthEntry,
  type PricePoint,
  type TrackedItem,
} from '../data/store.ts';
import { applyOffers, bestOf, offersToKeep, storeOf } from '../data/watch.ts';
import { renderBasket, renderCompare, renderTracked, type TrackedActions } from '../ui/lists.ts';
import { SOURCES } from '../sources/registry.ts';
import { CAPTURE_DIR, saveCaptures, testOffscreen } from '../services/diagnostics.ts';
import { h } from '../ui/dom.ts';
import { fetchHtml } from '../services/fetcher.ts';
import { icon } from '../ui/icons.ts';
import { runSearch } from '../services/search.ts';
import {
  DEFAULT_FILTERS,
  filterResults,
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
  type Filters,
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
  toggleSettings: byId<HTMLButtonElement>('toggle-settings'),
  message: byId('message'),
  welcome: byId('welcome'),
  reference: byId('reference'),
  progress: byId('progress'),
  hero: byId('hero'),
  filters: byId('filters'),
  results: byId('results'),
  settings: byId('settings'),
  content: byId('content'),
  views: byId('views'),
  openTracked: byId<HTMLButtonElement>('open-tracked'),
  openBasket: byId<HTMLButtonElement>('open-basket'),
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
let trackedStatus = '';
const compared = new Map<string, ScoredOffer>();
let view: 'search' | 'tracked' | 'basket' | 'compare' = 'search';
/** Searches already written to the price history and the source health log. */
const recorded = new Set<number>();
/** The models list a tapped row came from, so "Modellere dön" shows it again without searching. */
let keptModels: SearchSnapshot | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// Static icons.
els.form.querySelector('.search-icon')?.append(icon('search', 16));
els.toggleSettings.append(icon('sliders', 17));
els.fromPage.append(icon('target', 15), 'Bu sayfadaki ürünü ara');
els.openTracked.append(icon('bell', 17), document.createElement('b'));
els.openBasket.append(icon('cart', 17), document.createElement('b'));

let messageTimer: ReturnType<typeof setTimeout> | undefined;

function showMessage(text: string, tone: 'info' | 'error' = 'info'): void {
  clearTimeout(messageTimer);
  els.message.textContent = text;
  els.message.className = `message ${tone}`;
  els.message.hidden = text === '';
}

const UNDO_MS = 10_000;

/** One tap removes, so the message line takes it back for a while: a tracked item carries a target and its history. */
function offerUndo(text: string, undo: () => Promise<void>): void {
  showMessage(text);
  const button = h('button', { type: 'button', class: 'button ghost' }, 'Geri al');
  button.addEventListener('click', () => {
    showMessage('');
    void undo();
  });
  els.message.append(button);
  messageTimer = setTimeout(() => showMessage(''), UNDO_MS);
}

/** Back where it was, unless another window has put it back already. */
const putBack = <T extends { readonly id: string }>(list: readonly T[], item: T, at: number): T[] =>
  list.some((x) => x.id === item.id) ? [...list] : [...list.slice(0, at), item, ...list.slice(at)];

/** Takes an item off a stored list, and offers it back as it was stored, where it was. */
async function takeOut<T extends { readonly id: string }>(
  update: (change: (list: T[]) => T[]) => Promise<T[]>,
  id: string,
  text: string,
  shown: (list: T[]) => void,
): Promise<void> {
  let removed: T | undefined;
  let at = 0;
  shown(
    await update((list) => {
      at = list.findIndex((x) => x.id === id);
      removed = list[at];
      return list.filter((x) => x.id !== id);
    }),
  );
  const item = removed;
  if (item) offerUndo(text, async () => shown(await update((list) => putBack(list, item, at))));
}

function showTracked(list: TrackedItem[]): void {
  tracked = list;
  updateHeaderCounts();
  if (view === 'tracked') showView('tracked');
  render();
}

function showBasket(list: BasketItem[]): void {
  basket = list;
  updateHeaderCounts();
  if (view === 'basket') showView('basket');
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
      showMessage('En çok 4 ürün karşılaştırılabilir.');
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
  showMessage(verdict ? `Kaydedildi: "${verdict === 'same' ? 'aynı ürün' : 'farklı ürün'}". Bu çift bundan sonra hep böyle sayılır.` : 'Düzeltme kaldırıldı.');
  render();
}

function updateHeaderCounts(): void {
  els.openTracked.querySelector('b')!.textContent = tracked.length ? String(tracked.length) : '';
  els.openBasket.querySelector('b')!.textContent = basket.length ? String(basket.reduce((n, b) => n + b.quantity, 0)) : '';
}

function showView(next: typeof view): void {
  view = next;
  const other = next !== 'search';
  els.content.hidden = other;
  els.views.hidden = !other;
  els.compareBar.hidden = other || compared.size < 2;
  if (next === 'tracked') {
    renderTracked(els.views, tracked, trackedActions, trackedStatus);
  } else if (next === 'basket') {
    renderBasket(els.views, basket, basketActions);
  } else if (next === 'compare') {
    renderCompare(els.views, [...compared.values()], () => showView('search'));
  }
  window.scrollTo({ top: 0 });
}

const trackedActions: TrackedActions = {
  onBack: () => showView('search'),
  onSearch: (item: TrackedItem) => {
    showView('search');
    void search({ listing: item.request.listing, imageUrl: item.request.imageUrl ?? null, pageUrl: item.request.pageUrl ?? null });
  },
  onRemove: (item: TrackedItem) => takeOut(updateTracked, item.id, 'Takipten çıkarıldı.', showTracked),
  onChange: async (id, choices) => {
    tracked = await updateTracked((list) => list.map((t) => (t.id === id ? { ...t, ...choices } : t)));
  },
  onCheckNow: async () => {
    trackedStatus = 'Kontrol ediliyor…';
    showView('tracked');
    const message: Message = { type: 'check-tracked-now' };
    const r = (await chrome.runtime.sendMessage(message)) as CheckResult | undefined;
    tracked = await loadTracked();
    trackedStatus = r ? `${r.checked} ürün kontrol edildi. ${r.notes.length ? r.notes.join(' · ') : 'Değişiklik yok.'}` : 'Kontrol yapılamadı.';
    showView('tracked');
  },
};

const basketActions = {
  onBack: () => showView('search'),
  onQuantity: async (item: BasketItem, quantity: number) => {
    showBasket(await updateBasket((list) => list.map((b) => (b.id === item.id ? { ...b, quantity } : b))));
  },
  onRemove: (item: BasketItem) => takeOut(updateBasket, item.id, 'Sepetten çıkarıldı.', showBasket),
  onSearch: (item: BasketItem) => {
    showView('search');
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
    showMessage('Takibe alındı: fiyat düşünce ya da stoğa girince bildirim gelir. Hedef fiyatı "Takip" ekranında yazabilirsin.');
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
  showMessage(`Sepete eklendi. Sepette ${basket.length} ürün var; en ucuz mağaza dağılımı "Sepet" ekranında.`);
}

/** Once per finished search: price history, source health, and fresh prices for tracked and basket items. */
function healthOf(s: SearchSnapshot): Record<string, HealthEntry> {
  const entries: Record<string, HealthEntry> = {};
  for (const src of s.sources) {
    if (src.state === 'disabled' || src.state === 'waiting' || src.state === 'running') continue;
    entries[src.id] = { at: s.startedAt, state: src.state, count: src.count, method: src.method || 'none' };
  }
  return entries;
}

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
  if (view !== 'search') {
    els.compareBar.hidden = true;
    return;
  }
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
    if (s.phase === 'done') void recordFinished(s);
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
  renderResults(els.results, visible, snapshot.phase === 'done', settings.memberships, render, cardActions);
  renderCompareBar();
  if (snapshot.phase === 'done') void recordFinished(snapshot);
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
  const open = h('button', { type: 'button', class: 'button primary' }, icon('columns', 14), `${compared.size} ürünü karşılaştır`);
  open.addEventListener('click', () => showView('compare'));
  const clear = h('button', { type: 'button', class: 'button ghost' }, 'Temizle');
  clear.addEventListener('click', () => {
    compared.clear();
    render();
  });
  els.compareBar.replaceChildren(open, clear);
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
  controller = new AbortController();
  snapshot = null;
  liveRows = null;
  compared.clear();
  showView('search');
  resetCards();
  history = await loadHistory(feedbackKey(request.listing.title));
  showMessage('');
  els.settings.hidden = true;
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
      },
      controller.signal,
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
    showMessage('Daha belirgin yaz: ürünün türünü ("buharlı temizleyici") ya da markasını ve modelini ("Karcher SC 3").', 'info');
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
  const notice = 'Bu sayfada bir ürün bulamadım. Ürünün adını ya da linkini yazıp ara.';
  if (quiet && !snapshot) {
    showResultsArea(false);
    renderWelcome(els.welcome, notice);
  } else {
    showMessage(notice, quiet ? 'info' : 'error');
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
async function downloadFeedback(): Promise<void> {
  const pair = (f: FeedbackRecord) => ['sahip', f.refTitle, null, f.candTitle, f.candPrice, null];
  const data = {
    source: `gital uygun fiyat düzeltmeleri, ${new Date().toISOString().slice(0, 10)}`,
    fields: ['kategori', 'aranan başlık', 'aranan fiyat', 'aday başlık', 'aday fiyat', 'aday marka alanı'],
    positives: feedback.filter((f) => f.verdict === 'same').map(pair),
    negatives: feedback.filter((f) => f.verdict === 'different').map(pair),
  };
  const url = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 1))}`;
  await chrome.downloads.download({ url, filename: `${CAPTURE_DIR}/duzeltmeler-${Date.now()}.json`, saveAs: false });
  showMessage(`Düzeltmeler İndirilenler/${CAPTURE_DIR} klasörüne kaydedildi.`);
}

function numberField(label: string, value: number, min: number, max: number): [HTMLElement, () => number] {
  const input = h('input', { type: 'number', min, max, value });
  return [
    h('label', { class: 'row' }, h('span', {}, label), input),
    () => {
      const v = Math.min(max, Math.max(min, Math.round(Number(input.value) || 0)));
      input.value = String(v);
      return v;
    },
  ];
}

let readSettings: (() => Settings) | null = null;

/** Takes the Settings panel's controls as the settings: scores, saves and draws again. */
async function applySettings(): Promise<void> {
  if (!readSettings) return;
  settings = readSettings();
  rescore();
  await saveSettings(settings);
  render();
}

function renderSettings(): void {
  const sourceBoxes = SOURCES.map((s) => {
    const box = h('input', { type: 'checkbox', value: s.id });
    box.checked = !settings.disabledSources.includes(s.id);
    return { id: s.id, box, el: h('label', { class: 'check' }, box, s.name, s.experimental ? h('small', {}, ' deneysel') : null) };
  });
  const memberKeys: [keyof Memberships, string][] = [
    ['trendyolPlus', 'Trendyol Plus'],
    ['hepsiburadaPremium', 'Hepsiburada Premium'],
    ['amazonPrime', 'Amazon Prime'],
  ];
  const memberBoxes = memberKeys.map(([key, label]) => {
    const box = h('input', { type: 'checkbox' });
    box.checked = settings.memberships[key];
    return { key, box, el: h('label', { class: 'check' }, box, label) };
  });
  const cardBoxes = CARD_PROGRAMS.map((name) => {
    const box = h('input', { type: 'checkbox' });
    box.checked = settings.cards.includes(name);
    return { name, box, el: h('label', { class: 'check' }, box, name) };
  });
  const acceptKeys: [keyof Settings['accept'], string][] = [
    ['ignoreColor', 'Renk farkı önemli değil'],
    ['ignoreSize', 'Beden, boy ve kesim farkı önemli değil'],
    ['acceptImporter', 'İthalatçı garantili olabilir'],
    ['acceptRefurbished', 'Yenilenmiş olabilir'],
  ];
  const acceptBoxes = acceptKeys.map(([key, label]) => {
    const box = h('input', { type: 'checkbox' });
    box.checked = Boolean(settings.accept[key]);
    return { key, box, el: h('label', { class: 'check' }, box, label) };
  });
  const exportFeedback = h('button', { type: 'button', class: 'button' }, icon('download', 14), `Düzeltmelerimi dışa aktar (${feedback.length})`);
  exportFeedback.addEventListener('click', () => void downloadFeedback());
  const [queriesEl, queries] = numberField('Kaynak başına sorgu', settings.queriesPerSource, 1, 3);
  const [verifyEl, verify] = numberField('Mağazada doğrulanacak teklif', settings.verifyTop, 0, 10);
  const [expandEl, expand] = numberField('Satıcıları ayrıca okunacak sayfa', settings.expandAggregates, 0, 5);

  // Every change is saved at once (the section's `change` listener, below): there is no save button.
  readSettings = () => ({
    disabledSources: sourceBoxes.filter((s) => !s.box.checked).map((s) => s.id),
    memberships: Object.fromEntries(memberBoxes.map((m) => [m.key, m.box.checked])) as unknown as Memberships,
    queriesPerSource: queries(),
    verifyTop: verify(),
    expandAggregates: expand(),
    cards: cardBoxes.filter((c) => c.box.checked).map((c) => c.name),
    accept: Object.fromEntries(acceptBoxes.map((a) => [a.key, a.box.checked])),
  });

  const diagOut = h('p', { class: 'diag-out' });
  const capture = h('button', { type: 'button', class: 'button' }, icon('download', 14), 'Son aramanın sayfalarını kaydet');
  capture.addEventListener('click', async () => {
    diagOut.textContent = 'Kaydediliyor…';
    const r = await saveCaptures(snapshot?.request.listing.title ?? null);
    diagOut.textContent = `Kaydedildi: İndirilenler/${r.folder} (${r.files} dosya).`;
  });
  const bench = h('button', { type: 'button', class: 'button' }, 'Test modunu aç');
  bench.addEventListener('click', () => void chrome.tabs.create({ url: chrome.runtime.getURL('bench.html') }));
  const offscreen = h('button', { type: 'button', class: 'button' }, 'Arka plan ayrıştırma testi');
  offscreen.addEventListener('click', async () => {
    diagOut.textContent = 'Deneniyor…';
    diagOut.textContent = `Offscreen belge: ${await testOffscreen()}`;
  });

  els.settings.replaceChildren(
    h('h2', {}, 'Ayarlar'),
    h('fieldset', {}, h('legend', {}, 'Kaynaklar'), h('div', { class: 'grid' }, ...sourceBoxes.map((s) => s.el))),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Üyelikler'),
      ...memberBoxes.map((m) => m.el),
      h('p', { class: 'note' }, '"Sana maliyeti" işaretli üyeliklerinin fiyatıyla hesaplanır; üyeliksiz fiyat kartta üstü çizili görünür.'),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Kart programlarım'),
      h('div', { class: 'grid' }, ...cardBoxes.map((c) => c.el)),
      h('p', { class: 'note' }, 'Yalnız program adı saklanır; kart numarası istenmez. Taksit üst sınırları BDDK kurallarına göre gösterilir.'),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Kabul ettiklerim'),
      ...acceptBoxes.map((a) => a.el),
      h('p', { class: 'note' }, 'İşaretlediğin farklar puan düşürmez; teklif yine "Neden?" listesinde not olarak görünür.'),
    ),
    h('fieldset', {}, h('legend', {}, 'Arama'), queriesEl, verifyEl, expandEl),
    h(
      'fieldset',
      { style: 'margin-top:12px' },
      h('legend', {}, 'Tanılama'),
      h('p', { class: 'note' }, `Sayfalar yalnız bu bilgisayardaki İndirilenler/${CAPTURE_DIR} klasörüne kaydedilir; hiçbir yere gönderilmez.`),
      capture,
      offscreen,
      bench,
      exportFeedback,
      diagOut,
    ),
  );
}

function mountFilters(): void {
  renderFilters(els.filters, filters, (f) => {
    filters = f;
    mountFilters();
    render();
  });
}

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  void searchText(els.input.value);
});
els.settings.addEventListener('change', () => void applySettings());
els.fromPage.addEventListener('click', () => void searchActivePage(false));
els.openTracked.addEventListener('click', () => {
  void loadTracked().then((t) => {
    tracked = t;
    showView(view === 'tracked' ? 'search' : 'tracked');
  });
});
els.openBasket.addEventListener('click', () => showView(view === 'basket' ? 'search' : 'basket'));
els.toggleSettings.addEventListener('click', () => {
  els.settings.hidden = !els.settings.hidden;
  els.toggleSettings.setAttribute('aria-pressed', String(!els.settings.hidden));
  if (!els.settings.hidden) renderSettings();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[PENDING_SEARCH_KEY]?.newValue) void takePending();
});

void (async () => {
  settings = await loadSettings();
  [feedback, tracked, basket] = await Promise.all([loadFeedback(), loadTracked(), loadBasket()]);
  broken = brokenSources(await loadHealth());
  updateHeaderCounts();
  mountFilters();
  // Opening the panel never starts a search by itself: only the icon, the page button or the owner do.
  if (await takePending()) return;
  if (await restoreLast()) return;
  showResultsArea(false);
  renderWelcome(els.welcome, null);
})();

