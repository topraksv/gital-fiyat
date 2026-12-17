import { loadSettings, membershipPrograms } from '../data/settings.ts';
import { loadBasket, loadFeedback, loadTracked, updateBasket, updateTracked, type BasketItem, type SavedOffer, type TrackedItem } from '../data/store.ts';
import { TIMEOUT_MS } from '../services/fetcher.ts';
import { applyOffers, basketNote, keptThroughSearch, mergeBasket, mergeChecked, readAgain } from '../data/watch.ts';
import {
  CHALLENGE_TITLE,
  PENDING_SEARCH_KEY,
  PRODUCT_NAME,
  externalRequest,
  admitted,
  type CheckResult,
  type FetchViaTabResponse,
  type FullSearchResult,
  type Message,
  type ParsedProduct,
  type PendingSearch,
  type ReadProductResponse,
  type StartSearchResponse,
} from '../services/messages.ts';

const MENU_ID = 'gital-uygun-fiyat-selection';

// Content scripts speak for their pages: they never see what the owner tracks.
void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU_ID, title: `${PRODUCT_NAME} ile ara: “%s”`, contexts: ['selection'] });
  scheduleChecks();
});
chrome.runtime.onStartup.addListener(scheduleChecks);

// ---------- Tracking: light check every 30 minutes, full search every 6 hours (docs/ARCHITECTURE.md) ----------

const LIGHT = 'track-light';
const FULL_EVERY_MS = 6 * 36e5;

function scheduleChecks(): void {
  void chrome.alarms.get(LIGHT).then((a) => {
    if (!a) void chrome.alarms.create(LIGHT, { periodInMinutes: 30, delayInMinutes: 1 });
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LIGHT) void checkTracked();
});

async function ensureOffscreen(): Promise<void> {
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Takip edilen ürünlerin mağaza sayfalarındaki fiyatı okumak',
    });
  } catch (e) {
    if (!/single offscreen|already/i.test(String(e))) throw e;
  }
}

const sendToOffscreen = <T>(message: Message): Promise<T> => chrome.runtime.sendMessage(message) as Promise<T>;

/**
 * Reads one store page in the offscreen document, or null when it gave nothing: unreachable, unparsed, or showing
 * another product. A Cimri offer, saved when Cimri was a source, is a search page.
 */
async function readPage(offer: SavedOffer): Promise<SavedOffer | null> {
  if (/\/arama\?/.test(offer.url)) return null;
  try {
    const res = await fetch(offer.url, { credentials: 'include', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return res.status === 404 ? { ...offer, inStock: false } : null;
    const parsed = await sendToOffscreen<ParsedProduct>({ type: 'parse-product', html: await res.text(), url: res.url });
    if (!parsed?.ok || parsed.price === null) return parsed?.inStock == null ? null : { ...offer, inStock: parsed.inStock };
    const again = readAgain(offer, { price: parsed.price, inStock: parsed.inStock, title: parsed.title, brand: parsed.brand });
    // readAgain hands the offer itself back when the page shows another product.
    return again === offer ? null : again;
  } catch {
    return null;
  }
}

const lightCheck = async (offer: SavedOffer): Promise<SavedOffer> => (await readPage(offer)) ?? offer;

/**
 * A saved offer of a store the search could not read stays only when its own page is read now: one that neither
 * the search nor its page reads would otherwise hold its old price, and maybe `best`, through every search.
 */
const keptRead = async (offers: readonly SavedOffer[]): Promise<SavedOffer[]> =>
  (await Promise.all(offers.map(readPage))).filter((o): o is SavedOffer => o !== null);

let checking: Promise<CheckResult> | null = null;

/**
 * Re-checks every tracked item and notifies the owner of drops, target prices, stock and store changes; then the
 * basket, whose changed total is one notification (SPEC 8.5).
 */
function checkTracked(): Promise<CheckResult> {
  checking ??= (async () => {
    const items = await loadTracked();
    const basket = await loadBasket();
    if (!items.length && !basket.length) return { checked: 0, notes: [] };
    await ensureOffscreen();
    const settings = await loadSettings();
    const feedback = await loadFeedback();
    const notes: string[] = [];
    const next: TrackedItem[] = [];
    for (const item of items) {
      const now = Date.now();
      let offers: readonly SavedOffer[] = item.offers;
      let kind: 'light' | 'full' = 'light';
      if (now - item.lastFull >= FULL_EVERY_MS) {
        const full = await sendToOffscreen<FullSearchResult>({
          type: 'full-search',
          request: item.request,
          settings,
          options: { memberships: membershipPrograms(settings.memberships), match: settings.accept, feedback },
        });
        // A search that found nothing still ran: the saved offers are read again, and it waits 6 hours.
        if (full?.ok) {
          kind = 'full';
          offers = full.offers.length
            ? [...full.offers, ...(await keptRead(keptThroughSearch(item.offers, full.offers, full.unread)))]
            : await Promise.all(item.offers.map(lightCheck));
        }
      }
      if (kind === 'light') offers = await Promise.all(item.offers.map(lightCheck));
      const result = applyOffers(item, offers, now, kind);
      next.push(result.item);
      for (const note of result.notes) {
        notes.push(`${item.title}: ${note}`);
        const top = [...result.item.offers].sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))[0];
        notify(`track:${item.id}`, item.title, note, top?.url ?? null);
      }
    }
    await updateTracked((stored) => mergeChecked(stored, items, next));
    // An offer a tracked item just read is not fetched a second time.
    const fresh = new Map(next.flatMap((i) => i.offers.map((o) => [o.id, o] as const)));
    const checkedBasket: BasketItem[] = [];
    for (const item of basket) checkedBasket.push({ ...item, offers: await Promise.all(item.offers.map((o) => fresh.get(o.id) ?? lightCheck(o))) });
    const note = basketNote(basket, checkedBasket);
    if (note) {
      notes.push(note);
      notify('basket', 'Sepet', note, null);
    }
    await updateBasket((stored) => mergeBasket(stored, basket, checkedBasket));
    await chrome.offscreen.closeDocument().catch(() => undefined);
    return { checked: items.length, notes };
  })().finally(() => {
    checking = null;
  });
  return checking;
}

function notify(key: string, title: string, note: string, url: string | null): void {
  const id = `${key}:${Date.now()}`;
  if (url) void chrome.storage.session.set({ [id]: url });
  void chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title: title.slice(0, 80),
    message: note,
    priority: 1,
  });
}

chrome.notifications.onClicked.addListener((id) => {
  void chrome.storage.session.get(id).then((v) => {
    const url = v[id] as string | undefined;
    if (url) void chrome.tabs.create({ url });
    void chrome.notifications.clear(id);
  });
});

// The icon opens the panel *and* searches the open page, so the panel is opened here, not by Edge.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

chrome.action.onClicked.addListener((tab) => {
  void openPanel(tab.id);
  void setPending({ kind: 'active-tab', createdAt: Date.now() });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;
  void openPanel(tab?.id);
  void setPending({
    kind: 'listing',
    listing: { title: info.selectionText.trim().slice(0, 300) },
    imageUrl: null,
    pageUrl: tab?.url ?? null,
    createdAt: Date.now(),
  });
});

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!admitted(message?.type, sender.url, chrome.runtime.getURL(''))) return false;
  switch (message.type) {
    case 'start-search': {
      const opening = openPanel(sender.tab?.id);
      void setPending({
        kind: 'listing',
        listing: message.listing,
        imageUrl: message.imageUrl,
        pageUrl: message.pageUrl,
        createdAt: Date.now(),
      });
      void opening.then((opened) => sendResponse({ opened } satisfies StartSearchResponse));
      return true;
    }
    case 'read-active-product':
      void readActiveProduct().then(sendResponse);
      return true;
    case 'fetch-via-tab':
      void fetchViaTab(message.url, message.waitMs).then(sendResponse);
      return true;
    case 'check-tracked-now':
      void checkTracked().then(sendResponse, (e: unknown) => sendResponse({ checked: 0, notes: [`Kontrol hata verdi: ${String(e)}`] } satisfies CheckResult));
      return true;
    default:
      // Messages for other contexts (offscreen document) are not answered here.
      return false;
  }
});

/** gital's searches are a person's clicks: a page sending in a loop would otherwise open tab after tab. */
const EXTERNAL_GAP_MS = 3000;
let lastExternalSearch = 0;

chrome.runtime.onMessageExternal.addListener((message: unknown, sender, sendResponse) => {
  const now = Date.now();
  const request = externalRequest(message, sender.url, now);
  if (!request) return false;
  if (request.kind === 'ping') {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return false;
  }
  if (now - lastExternalSearch < EXTERNAL_GAP_MS) {
    sendResponse({ ok: false, opened: false });
    return false;
  }
  lastExternalSearch = now;
  // Where Edge refuses the panel, it opens as a tab.
  const opening = openPanel(sender.tab?.id);
  void setPending(request.pending).then(async () => {
    const opened = await opening;
    if (!opened) await chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html') });
    sendResponse({ ok: true, opened });
  });
  return true;
});

/** Called before any await, so the click's user gesture still reaches open(). */
const openPanel = (tabId?: number) => (tabId === undefined ? Promise.resolve(false) : chrome.sidePanel.open({ tabId }).then(() => true, () => false));

async function setPending(pending: PendingSearch): Promise<void> {
  await chrome.storage.session.set({ [PENDING_SEARCH_KEY]: pending });
}

async function readActiveProduct(): Promise<ReadProductResponse> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const pageUrl = tab?.url ?? '';
  const none: ReadProductResponse = { listing: null, imageUrl: null, pageUrl };
  if (tab?.id === undefined || !pageUrl.startsWith('https://')) return none;
  const ask = () => chrome.tabs.sendMessage(tab.id as number, { type: 'read-product' } satisfies Message) as Promise<ReadProductResponse>;
  try {
    return await ask();
  } catch {
    // The tab was opened before the extension was installed or reloaded: inject the content script.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      return await ask();
    } catch {
      return none;
    }
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Opens the page in a background tab so the browser itself passes bot checks and runs the page's
 * JavaScript, then returns the rendered HTML and closes the tab.
 */
async function fetchViaTab(url: string, waitMs: number): Promise<FetchViaTabResponse> {
  let tabId: number | undefined;
  try {
    const tab = await chrome.tabs.create({ url, active: false });
    tabId = tab.id;
    if (tabId === undefined) return { ok: false, error: 'Sekme açılamadı' };
    await waitForLoad(tabId, 20_000);
    let snapshot = await readTab(tabId);
    const deadline = Date.now() + 15_000;
    while (snapshot && CHALLENGE_TITLE.test(snapshot.title) && Date.now() < deadline) {
      await sleep(1000);
      snapshot = await readTab(tabId);
    }
    if (!snapshot) return { ok: false, error: 'Sayfa okunamadı' };
    if (CHALLENGE_TITLE.test(snapshot.title)) return { ok: false, error: 'Bot doğrulaması geçilemedi' };
    await sleep(waitMs);
    snapshot = (await readTab(tabId)) ?? snapshot;
    return { ok: true, html: snapshot.html, finalUrl: snapshot.url, title: snapshot.title };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    if (tabId !== undefined) chrome.tabs.remove(tabId).catch(() => undefined);
  }
}

function waitForLoad(tabId: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(() => done(), timeoutMs);
    function done() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs
      .get(tabId)
      .then((t) => {
        if (t.status === 'complete') done();
      })
      .catch(() => done());
  });
}

interface TabSnapshot {
  readonly title: string;
  readonly html: string;
  readonly url: string;
}

async function readTab(tabId: number): Promise<TabSnapshot | null> {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({ title: document.title, html: document.documentElement.outerHTML, url: location.href }),
    });
    return (result?.result as TabSnapshot | undefined) ?? null;
  } catch {
    return null;
  }
}
