import type { Message, OffscreenParseResponse } from './messages.ts';
import { loadSettings } from '../data/settings.ts';
import { fetchLog } from './fetcher.ts';
import { scrubCapture } from './scrub.ts';

/** Folder under the browser's download directory where captures are saved. */
export const CAPTURE_DIR = 'gital-uygun-fiyat-tani';

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

async function download(content: string, type: string, filename: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([content], { type }));
  try {
    await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

/**
 * Saves every page fetched in this session (HTML) and a summary (statuses, parse results) to
 * Downloads/gital-uygun-fiyat-tani/<time>/, personal fields emptied. Nothing is sent anywhere; the owner
 * shares the folder if wanted.
 */
export async function saveCaptures(lastQuery: string | null): Promise<{ folder: string; files: number }> {
  const folder = `${CAPTURE_DIR}/${stamp()}`;
  const entries = [...fetchLog];
  let i = 0;
  for (const e of entries) {
    if (!e.result.html) continue;
    i++;
    const name = `${String(i).padStart(2, '0')}-${e.sourceId}-${e.purpose}.html`;
    // A link carries a store's token as a page does (Kitapyurdu's `s_token`).
    await download(`<!-- ${scrubCapture(e.url)} -->\n${scrubCapture(e.result.html)}`, 'text/html', `${folder}/${name}`);
  }
  const summary = {
    savedAt: new Date().toISOString(),
    extensionVersion: chrome.runtime.getManifest().version,
    userAgent: navigator.userAgent,
    lastQuery,
    settings: await loadSettings(),
    requests: entries.map((e) => ({
      at: new Date(e.at).toISOString(),
      sourceId: e.sourceId,
      purpose: e.purpose,
      url: scrubCapture(e.url),
      status: e.result.status,
      via: e.result.via,
      blocked: e.result.blocked,
      error: e.result.error ?? null,
      ms: Math.round(e.result.ms),
      bytes: e.result.html.length,
      parsed: e.parsed ?? null,
      method: e.method ?? null,
    })),
  };
  await download(JSON.stringify(summary, null, 2), 'application/json', `${folder}/summary.json`);
  return { folder, files: i + 1 };
}

/** Checks whether this browser supports offscreen documents (needed later for background alarms). */
export async function testOffscreen(): Promise<string> {
  if (!chrome.offscreen?.createDocument) return 'Desteklenmiyor: chrome.offscreen API yok';
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'HTML sayfalarını arka planda ayrıştırmak',
    });
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (!/single offscreen/i.test(text)) return `Desteklenmiyor: ${text}`;
  }
  try {
    const message: Message = { type: 'offscreen-parse', html: '<p id="x">tamam</p>' };
    const r = (await chrome.runtime.sendMessage(message)) as OffscreenParseResponse | undefined;
    return r?.ok && r.text === 'tamam' ? 'Destekleniyor' : 'Belge açıldı ama yanıt vermedi';
  } finally {
    await chrome.offscreen.closeDocument().catch(() => undefined);
  }
}
