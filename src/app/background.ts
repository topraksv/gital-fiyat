import { checkTracked, openNotified } from '../services/track.ts';
import { fetchViaTab, readActiveProduct } from '../services/tabs.ts';
import {
  PENDING_SEARCH_KEY,
  PRODUCT_NAME,
  externalRequest,
  admitted,
  type CheckResult,
  type Message,
  type PendingSearch,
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

function scheduleChecks(): void {
  void chrome.alarms.get(LIGHT).then((a) => {
    if (!a) void chrome.alarms.create(LIGHT, { periodInMinutes: 30, delayInMinutes: 1 });
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LIGHT) void checkTracked();
});

chrome.notifications.onClicked.addListener((id) => {
  void openNotified(id);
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
    // Chosen words are typed words: the models that carry them are listed first, as from the search box.
    pageUrl: null,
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
      void checkTracked().then(sendResponse, (e: unknown) => sendResponse({ checked: 0, notes: [`Kontrol hata verdi: ${String(e)}`], failed: true } satisfies CheckResult));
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

