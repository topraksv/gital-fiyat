import { vi } from 'vitest';

const tick = () => new Promise((done) => setTimeout(done, 0));
export const unreadable = new Error('storage unavailable');

/**
 * The browser's storage, slow enough for changes to interleave, and its lock manager as the worker and the panel
 * share it. `more` adds the other chrome APIs a test drives.
 */
export function stubBrowser(stored: Record<string, unknown>, readable = true, more: Record<string, unknown> = {}) {
  vi.stubGlobal('chrome', {
    ...more,
    storage: {
      ...(more['storage'] as object | undefined),
      local: {
        get: async (key: string) => (await tick(), readable ? { [key]: stored[key] } : Promise.reject(unreadable)),
        set: async (v: Record<string, unknown>) => void (await tick(), Object.assign(stored, v)),
      },
    },
  });
  const held = new Map<string, Promise<unknown>>();
  vi.stubGlobal('navigator', {
    locks: {
      request: (name: string, run: () => Promise<unknown>) => {
        const next = (held.get(name) ?? Promise.resolve()).then(run);
        held.set(name, next.catch(() => undefined));
        return next;
      },
    },
  });
  return stored;
}
