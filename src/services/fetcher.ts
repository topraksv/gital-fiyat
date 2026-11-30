import { CHALLENGE_TITLE, type FetchViaTabResponse, type Message } from './messages.ts';

export type FetchPurpose = 'search' | 'product' | 'verify' | 'link';

export interface FetchResult {
  readonly ok: boolean;
  readonly status: number;
  readonly html: string;
  readonly finalUrl: string;
  readonly via: 'fetch' | 'tab' | 'cache';
  /** A bot-protection page came back instead of the content. */
  readonly blocked: boolean;
  readonly error?: string;
  readonly ms: number;
}

export interface FetchLogEntry {
  readonly at: number;
  readonly url: string;
  readonly sourceId: string;
  readonly purpose: FetchPurpose;
  readonly result: FetchResult;
  parsed?: number;
  method?: string;
}

export interface FetchOptions {
  readonly sourceId: string;
  readonly purpose: FetchPurpose;
  readonly renderInTab?: boolean;
  readonly signal?: AbortSignal;
}

const CACHE_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;
const PER_HOST = 2;
const TABS_AT_ONCE = 2;
const LOG_SIZE = 80;

let recorder: ((entry: FetchLogEntry) => void) | null = null;
/** Test mode (`bench.ts`) hears every request, cache hits included; diagnostics' `fetchLog` stays as it was. */
export function setFetchRecorder(fn: ((entry: FetchLogEntry) => void) | null): void {
  recorder = fn;
}

const cache = new Map<string, { at: number; result: FetchResult }>();
/** Recent requests with their HTML, kept in memory for the diagnostics capture. */
export const fetchLog: FetchLogEntry[] = [];

class Limiter {
  private active = 0;
  private readonly queue: (() => void)[] = [];
  private readonly max: number;
  constructor(max: number) {
    this.max = max;
  }
  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}

const hostLimiters = new Map<string, Limiter>();
const tabLimiter = new Limiter(TABS_AT_ONCE);
const limiterFor = (host: string): Limiter => {
  let l = hostLimiters.get(host);
  if (!l) hostLimiters.set(host, (l = new Limiter(PER_HOST)));
  return l;
};

export function isBlocked(status: number, html: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  if (CHALLENGE_TITLE.test(title)) return true;
  if (html.length < 30_000 && /cf-chl-|challenge-platform|validateCaptcha/.test(html)) return true;
  // A near-empty page with a blank title is an interstitial (Amazon answers scripts this way).
  return html.length < 5_000 && /^\s*(?:&nbsp;)?\s*$/.test(title);
}

/**
 * Fetches a page with the owner's cookies. If a bot check answers, the page is opened in a background
 * tab instead. Sources whose results are drawn by JavaScript always use the tab.
 */
let tabsAllowed = true;
/** Background checks never open tabs: a blocked page is reported as blocked instead. */
export function allowTabs(allowed: boolean): void {
  tabsAllowed = allowed;
}

export async function fetchHtml(url: string, options: FetchOptions): Promise<FetchResult> {
  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    const hit: FetchResult = { ...cached.result, via: 'cache', ms: 0 };
    recorder?.({ at: Date.now(), url, sourceId: options.sourceId, purpose: options.purpose, result: hit });
    return hit;
  }

  const host = new URL(url).host;
  const result = await limiterFor(host).run(async () => {
    if (options.renderInTab && tabsAllowed) return viaTab(url, 2500);
    const direct = await viaFetch(url, options.signal);
    if ((direct.ok && !direct.blocked) || direct.status === 404 || options.signal?.aborted || !tabsAllowed) return direct;
    const tab = await viaTab(url, 1200);
    return tab.ok && !tab.blocked ? tab : { ...direct, error: tab.error ?? direct.error };
  });

  if (result.ok && !result.blocked) cache.set(url, { at: Date.now(), result });
  const entry: FetchLogEntry = { at: Date.now(), url, sourceId: options.sourceId, purpose: options.purpose, result };
  fetchLog.push(entry);
  recorder?.(entry);
  if (fetchLog.length > LOG_SIZE) fetchLog.splice(0, fetchLog.length - LOG_SIZE);
  return result;
}

/** Records what a parser made of a fetched page, for diagnostics. */
export function noteParse(url: string, parsed: number, method: string): void {
  for (let i = fetchLog.length - 1; i >= 0; i--) {
    const entry = fetchLog[i];
    if (entry?.url === url) {
      entry.parsed = parsed;
      entry.method = method;
      return;
    }
  }
}

async function viaFetch(url: string, signal?: AbortSignal): Promise<FetchResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const res = await fetch(url, {
      credentials: 'include',
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    const html = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      html,
      finalUrl: res.url || url,
      via: 'fetch',
      blocked: isBlocked(res.status, html),
      ms: performance.now() - started,
    };
  } catch (e) {
    const error = controller.signal.aborted ? 'Zaman aşımı' : e instanceof Error ? e.message : String(e);
    return { ok: false, status: 0, html: '', finalUrl: url, via: 'fetch', blocked: false, error, ms: performance.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

async function viaTab(url: string, waitMs: number): Promise<FetchResult> {
  const started = performance.now();
  return tabLimiter.run(async () => {
    const message: Message = { type: 'fetch-via-tab', url, waitMs };
    const r = (await chrome.runtime.sendMessage(message)) as FetchViaTabResponse | undefined;
    const ms = performance.now() - started;
    if (!r || !r.ok) {
      return { ok: false, status: 0, html: '', finalUrl: url, via: 'tab', blocked: true, error: r ? r.error : 'Yanıt yok', ms };
    }
    return { ok: true, status: 200, html: r.html, finalUrl: r.finalUrl, via: 'tab', blocked: isBlocked(200, r.html), ms };
  });
}
