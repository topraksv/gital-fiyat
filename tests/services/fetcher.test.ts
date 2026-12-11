import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowTabs, fetchHtml, fetchLog, noteParse, setFetchRecorder, TIMEOUT_MS, type FetchLogEntry } from '../../src/services/fetcher.ts';

const options = { sourceId: 'shop', purpose: 'search' } as const;
const reply = (status: number, html: string, url = '') => ({ ok: status >= 200 && status < 300, status, url, text: async () => html });
const GOOD = `<html><head><title>Krups KM480D10 Kahve Makinesi</title></head><body>${'ürün '.repeat(1100)}</body></html>`;

let seq = 0;
const fresh = () => `https://shop.example/p/${++seq}`;

beforeEach(() => allowTabs(true));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setFetchRecorder(null);
});

const stubFetch = (answer: (url: string, init: RequestInit) => Promise<unknown>) => {
  const fn = vi.fn(answer);
  vi.stubGlobal('fetch', fn);
  return fn;
};
const stubTab = (answer: unknown) => {
  const send = vi.fn(async () => answer);
  vi.stubGlobal('chrome', { runtime: { sendMessage: send } });
  return send;
};

describe('fetchHtml', () => {
  it('tells a bot check from a page', async () => {
    allowTabs(false);
    const blockedBy = async (status: number, html: string) => {
      stubFetch(async () => reply(status, html));
      const r = await fetchHtml(fresh(), options);
      return [r.ok, r.blocked];
    };
    expect(await blockedBy(200, GOOD)).toEqual([true, false]);
    for (const status of [403, 429, 503]) expect(await blockedBy(status, GOOD)).toEqual([false, true]);
    expect(await blockedBy(200, '<title>Just a moment...</title>' + 'x'.repeat(6000))).toEqual([true, true]);
    expect(await blockedBy(200, '<title>Kahve</title><script src="/cdn-cgi/challenge-platform/x.js"></script>')).toEqual([true, true]);
    expect(await blockedBy(200, '<title>Kahve</title>' + 'cf-chl-'.repeat(9000))).toEqual([true, false]);
    expect(await blockedBy(200, '<title>&nbsp;</title>')).toEqual([true, true]);
    expect(await blockedBy(200, '<html><body>' + 'x'.repeat(6000) + '</body></html>')).toEqual([true, false]);
  });

  it('serves a repeat from memory for fifteen minutes, tells the recorder, and keeps no blocked page', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const heard: FetchLogEntry[] = [];
    setFetchRecorder((e) => heard.push(e));
    const fetchMock = stubFetch(async () => reply(200, GOOD, 'https://shop.example/final'));
    const url = fresh();

    const first = await fetchHtml(url, options);
    const again = await fetchHtml(url, options);
    expect(first).toMatchObject({ via: 'fetch', finalUrl: 'https://shop.example/final', html: GOOD });
    expect(again).toMatchObject({ via: 'cache', ms: 0, html: GOOD });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(heard.map((e) => e.result.via)).toEqual(['fetch', 'cache']);

    vi.advanceTimersByTime(15 * 60_000 + 1);
    expect((await fetchHtml(url, options)).via).toBe('fetch');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    allowTabs(false);
    stubFetch(async () => reply(403, GOOD));
    const blocked = fresh();
    await fetchHtml(blocked, options);
    expect((await fetchHtml(blocked, options)).via).toBe('fetch');
  });

  it('answers with the page as the address finally served it, or the one asked for when none is said', async () => {
    stubFetch(async () => reply(200, GOOD));
    const url = fresh();
    expect((await fetchHtml(url, options)).finalUrl).toBe(url);
  });

  it('reports a failed request by its message, and a timeout or an abort as a timeout', async () => {
    allowTabs(false);
    stubFetch(async () => Promise.reject(new Error('Failed to fetch')));
    expect(await fetchHtml(fresh(), options)).toMatchObject({ ok: false, status: 0, error: 'Failed to fetch', blocked: false });
    stubFetch(async () => Promise.reject('plain text'));
    expect((await fetchHtml(fresh(), options)).error).toBe('plain text');

    const hang = (_url: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    vi.useFakeTimers();
    stubFetch(hang);
    const slow = fetchHtml(fresh(), options);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expect((await slow).error).toBe('Zaman aşımı');

    const caller = new AbortController();
    const cancelled = fetchHtml(fresh(), { ...options, signal: caller.signal });
    caller.abort();
    expect((await cancelled).error).toBe('Zaman aşımı');
  });

  it('opens a background tab for a bot check, a source drawn by script, and says why when no tab helps', async () => {
    const tabPage = { ok: true, html: GOOD, finalUrl: 'https://shop.example/tab', title: 'Kahve' };
    const direct = stubFetch(async () => reply(403, GOOD));
    const send = stubTab(tabPage);
    expect(await fetchHtml(fresh(), options)).toMatchObject({ ok: true, via: 'tab', finalUrl: 'https://shop.example/tab', html: GOOD });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'fetch-via-tab', waitMs: 1200 }));

    direct.mockClear();
    send.mockClear();
    expect(await fetchHtml(fresh(), { ...options, renderInTab: true })).toMatchObject({ via: 'tab' });
    expect(direct).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ waitMs: 2500 }));

    stubTab({ ok: false, error: 'tab closed' });
    expect(await fetchHtml(fresh(), options)).toMatchObject({ ok: false, status: 403, blocked: true, via: 'fetch', error: 'tab closed' });
    stubTab(undefined);
    expect((await fetchHtml(fresh(), options)).error).toBe('Yanıt yok');
    stubFetch(async () => Promise.reject(new Error('offline')));
    stubTab({ ...tabPage, html: '<title>Robot Check</title>' });
    expect(await fetchHtml(fresh(), options)).toMatchObject({ ok: false, error: 'offline' });
  });

  it('leaves the tab out for a missing page, a cancelled search and a background check', async () => {
    const send = stubTab({ ok: true, html: GOOD, finalUrl: 'x', title: 'x' });
    stubFetch(async () => reply(404, ''));
    expect((await fetchHtml(fresh(), options)).status).toBe(404);

    stubFetch(async () => reply(403, GOOD));
    const caller = new AbortController();
    caller.abort();
    expect((await fetchHtml(fresh(), { ...options, signal: caller.signal })).blocked).toBe(true);

    allowTabs(false);
    expect((await fetchHtml(fresh(), options)).blocked).toBe(true);
    expect((await fetchHtml(fresh(), { ...options, renderInTab: true })).via).toBe('fetch');
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the last eighty requests, and notes on one what a reader made of its page', async () => {
    stubFetch(async () => reply(200, GOOD));
    const urls = Array.from({ length: 85 }, fresh);
    for (const url of urls) await fetchHtml(url, options);
    expect(fetchLog).toHaveLength(80);
    expect(fetchLog[0]?.url).toBe(urls[5]);

    noteParse(urls[84] ?? '', 7, 'json-ld');
    noteParse('https://shop.example/unknown', 1, 'cards');
    expect(fetchLog.at(-1)).toMatchObject({ parsed: 7, method: 'json-ld' });
    expect(fetchLog.filter((e) => e.parsed !== undefined)).toHaveLength(1);
  });
});
