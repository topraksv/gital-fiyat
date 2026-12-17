import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_DIR, saveCaptures } from '../../src/services/diagnostics.ts';
import { fetchLog, type FetchResult } from '../../src/services/fetcher.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetchLog.length = 0;
});

const result = (html: string, extra: Partial<FetchResult> = {}): FetchResult => ({ ok: true, status: 200, html, finalUrl: '', via: 'fetch', blocked: false, ms: 12.6, ...extra });

describe('saveCaptures', () => {
  it('saves each fetched page and a summary under one folder, with the shopper and tokens emptied', async () => {
    fetchLog.push(
      { at: 0, url: 'https://shop.example/p?s_token=xxxxxxxxxxxxxxxxxxxx', sourceId: 'shop', purpose: 'search', result: result('<script>{"email":"a@b.c"}</script>'), parsed: 3, method: 'json-ld' },
      { at: 1, url: 'https://slow.example/', sourceId: 'slow', purpose: 'product', result: result('', { ok: false, status: 0, error: 'timeout' }) },
    );
    const saved: { blob: Blob; filename: string }[] = [];
    const blobs = new Map<string, Blob>();
    const revoked: string[] = [];
    vi.useFakeTimers();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: (b: Blob) => (blobs.set(`blob:${blobs.size}`, b), `blob:${blobs.size - 1}`), revokeObjectURL: (u: string) => void revoked.push(u) }));
    vi.stubGlobal('chrome', {
      downloads: { download: async (o: { url: string; filename: string }) => void saved.push({ blob: blobs.get(o.url)!, filename: o.filename }) },
      runtime: { getManifest: () => ({ version: '1.2.3' }) },
      storage: { local: { get: async () => ({}) } },
    });

    const out = await saveCaptures('kahve makinesi');

    expect(out.files).toBe(2);
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(revoked).toEqual(['blob:0', 'blob:1']);
    expect(out.folder).toMatch(new RegExp(`^${CAPTURE_DIR}/\\d{4}-\\d\\d-\\d\\d-\\d\\d-\\d\\d-\\d\\d$`));
    expect(saved.map((s) => s.filename)).toEqual([`${out.folder}/01-shop-search.html`, `${out.folder}/summary.json`]);
    const page = await saved[0]!.blob.text();
    expect(page).not.toContain('xxxxxxxxxxxxxxxxxxxx');
    expect(page).not.toContain('a@b.c');
    const summary = JSON.parse(await saved[1]!.blob.text());
    expect(summary).toMatchObject({ extensionVersion: '1.2.3', lastQuery: 'kahve makinesi' });
    expect(summary.requests).toMatchObject([
      { sourceId: 'shop', error: null, ms: 13, parsed: 3, method: 'json-ld' },
      { sourceId: 'slow', error: 'timeout', bytes: 0, parsed: null, method: null },
    ]);
  });
});
