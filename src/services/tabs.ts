// What the service worker reads through tabs: the product on the open page, and a store page rendered in a
// background tab when a plain fetch meets a bot check.
import { CHALLENGE_TITLE, type FetchViaTabResponse, type Message, type ReadProductResponse } from './messages.ts';

export async function readActiveProduct(): Promise<ReadProductResponse> {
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
export async function fetchViaTab(url: string, waitMs: number): Promise<FetchViaTabResponse> {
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
