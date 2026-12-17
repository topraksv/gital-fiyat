import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchViaTab, readActiveProduct } from '../../src/services/tabs.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the open page', () => {
  const product = { listing: { title: 'Ürün' }, imageUrl: null, pageUrl: 'https://shop.test/p' };
  function stub(tab: { id?: number; url?: string } | undefined, answers: (Error | object)[]) {
    const injected: number[] = [];
    vi.stubGlobal('chrome', {
      tabs: {
        query: async () => (tab ? [tab] : []),
        sendMessage: async () => {
          const a = answers.shift()!;
          if (a instanceof Error) throw a;
          return a;
        },
      },
      scripting: { executeScript: async ({ target }: { target: { tabId: number } }) => void injected.push(target.tabId) },
    });
    return injected;
  }

  it('reads the product on an https page, injecting the reader into a tab opened before the extension', async () => {
    stub({ id: 3, url: 'https://shop.test/p' }, [product]);
    expect(await readActiveProduct()).toBe(product);
    const injected = stub({ id: 3, url: 'https://shop.test/p' }, [new Error('no receiver'), product]);
    expect(await readActiveProduct()).toBe(product);
    expect(injected).toEqual([3]);
  });

  it('reads nothing without a tab, on a page that is not https, or when the reader cannot reach it', async () => {
    stub(undefined, []);
    expect(await readActiveProduct()).toEqual({ listing: null, imageUrl: null, pageUrl: '' });
    stub({ id: 3, url: 'chrome://newtab' }, []);
    expect(await readActiveProduct()).toEqual({ listing: null, imageUrl: null, pageUrl: 'chrome://newtab' });
    stub({ url: 'https://shop.test/p' }, []);
    expect(await readActiveProduct(), 'no tab id').toEqual({ listing: null, imageUrl: null, pageUrl: 'https://shop.test/p' });
    stub({ id: 3, url: 'https://shop.test/p' }, [new Error('no receiver'), new Error('still none')]);
    expect(await readActiveProduct()).toEqual({ listing: null, imageUrl: null, pageUrl: 'https://shop.test/p' });
  });
});

describe('a store page read in a background tab', () => {
  type Snap = { title: string; html: string; url: string };
  const page = (title: string): Snap => ({ title, html: `<title>${title}</title>`, url: 'https://shop.test/p?r=1' });
  const challenge = page('Just a moment...');

  /** A tab whose reads come in turn, the last repeating; an Error throws and null reads nothing. */
  function stub(reads: (Snap | null | Error)[], tab: { id?: number; status?: string; get?: Error; create?: unknown; remove?: Error } = {}) {
    const listeners = new Set<(id: number, info: { status?: string }) => void>();
    const removed: number[] = [];
    vi.stubGlobal('chrome', {
      tabs: {
        create: async () => {
          if (tab.create) throw tab.create;
          return { id: 'id' in tab ? tab.id : 7 };
        },
        get: async () => {
          if (tab.get) throw tab.get;
          return { status: tab.status ?? 'complete' };
        },
        remove: async (id: number) => {
          removed.push(id);
          if (tab.remove) throw tab.remove;
        },
        onUpdated: { addListener: (l: never) => listeners.add(l), removeListener: (l: never) => listeners.delete(l) },
      },
      scripting: {
        executeScript: async ({ func }: { func: () => Snap }) => {
          const r = reads.length > 1 ? reads.shift() : reads[0];
          if (r instanceof Error) throw r;
          if (!r) return [];
          vi.stubGlobal('document', { title: r.title, documentElement: { outerHTML: r.html } });
          vi.stubGlobal('location', { href: r.url });
          return [{ result: func() }];
        },
      },
    });
    return { listeners, removed };
  }
  const settle = async <T>(p: Promise<T>) => {
    await vi.runAllTimersAsync();
    return p;
  };

  it('returns the page rendered once the bot check passes, and closes the tab', async () => {
    vi.useFakeTimers();
    const t = stub([challenge, challenge, page('Ürün'), null]);
    expect(await settle(fetchViaTab('https://shop.test/p', 500))).toEqual({ ok: true, html: '<title>Ürün</title>', finalUrl: 'https://shop.test/p?r=1', title: 'Ürün' });
    expect(t.removed).toEqual([7]);
  });

  it('waits for the tab to load, by its event or 20 seconds at most', async () => {
    vi.useFakeTimers();
    const t = stub([page('Ürün')], { status: 'loading' });
    const done = fetchViaTab('https://shop.test/p', 0);
    await vi.advanceTimersByTimeAsync(0);
    const [listener] = [...t.listeners];
    listener!(8, { status: 'complete' });
    listener!(7, { status: 'loading' });
    expect(t.listeners.size, 'another tab, or not loaded yet').toBe(1);
    listener!(7, { status: 'complete' });
    expect(t.listeners.size).toBe(0);
    expect(await settle(done)).toMatchObject({ ok: true });

    stub([page('Ürün')], { status: 'loading' });
    const slow = fetchViaTab('https://shop.test/p', 0);
    await vi.advanceTimersByTimeAsync(19_999);
    let finished = false;
    void slow.then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(finished).toBe(false);
    expect(await settle(slow)).toMatchObject({ ok: true });

    stub([page('Ürün')], { get: new Error('no tab') });
    expect(await settle(fetchViaTab('https://shop.test/p', 0)), 'a tab that cannot be asked is read as loaded').toMatchObject({ ok: true });
  });

  it('says why it read nothing', async () => {
    vi.useFakeTimers();
    const read = (reads: (Snap | null | Error)[], tab = {}) => (stub(reads, tab), settle(fetchViaTab('https://shop.test/p', 0)));
    expect(await read([page('x')], { id: undefined })).toEqual({ ok: false, error: 'Sekme açılamadı' });
    expect(await read([new Error('frame gone')])).toEqual({ ok: false, error: 'Sayfa okunamadı' });
    expect(await read([null])).toEqual({ ok: false, error: 'Sayfa okunamadı' });
    expect(await read([challenge]), 'still a challenge after 15 seconds').toEqual({ ok: false, error: 'Bot doğrulaması geçilemedi' });
    expect(await read([page('x')], { create: new Error('tabs refused') })).toEqual({ ok: false, error: 'tabs refused' });
    expect(await read([page('x')], { create: 'quota' })).toEqual({ ok: false, error: 'quota' });
    const t = stub([page('x')], { remove: new Error('already closed') });
    expect(await settle(fetchViaTab('https://shop.test/p', 0)), 'a tab already closed').toMatchObject({ ok: true });
    expect(t.removed).toEqual([7]);
  });
});
