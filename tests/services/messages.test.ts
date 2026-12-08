import { describe, expect, it } from 'vitest';
import { admitted, externalRequest, GITAL_WEB } from '../../src/services/messages.ts';

// What a web page may ask the extension: gital's path alone, and only a search shaped as gital sends it.
describe('externalRequest', () => {
  const from = `${GITAL_WEB}collection/1`;

  it('answers gital’s ping and turns its search into a pending listing', () => {
    expect(externalRequest({ type: 'gital-ping' }, from, 1)).toEqual({ kind: 'ping' });
    expect(externalRequest({ type: 'gital-search', title: '  Karcher SC 2  ', pageUrl: 'https://www.trendyol.com/k/p-1', price: 7222.05 }, from, 5)).toEqual({
      kind: 'search',
      pending: { kind: 'listing', listing: { title: 'Karcher SC 2', price: 7222.05 }, imageUrl: null, pageUrl: 'https://www.trendyol.com/k/p-1', createdAt: 5 },
    });
  });

  it('drops a link or a price it cannot trust, and keeps the search', () => {
    const request = externalRequest({ type: 'gital-search', title: 'Kettle', pageUrl: 'javascript:alert(1)', price: -3 }, from, 1);
    expect(request).toMatchObject({ pending: { listing: { price: null }, pageUrl: null } });
    expect(externalRequest({ type: 'gital-search', title: 'Kettle', pageUrl: `https://a.com/${'x'.repeat(2100)}`, price: Number.NaN }, from, 1)).toMatchObject({ pending: { pageUrl: null, listing: { price: null } } });
  });

  it('ignores every other page, shape and title', () => {
    expect(externalRequest({ type: 'gital-ping' }, 'https://topraksv.github.io/helix/', 1)).toBeNull();
    expect(externalRequest({ type: 'gital-ping' }, undefined, 1)).toBeNull();
    expect(externalRequest(null, from, 1)).toBeNull();
    expect(externalRequest('gital-ping', from, 1)).toBeNull();
    expect(externalRequest({ type: 'start-search', title: 'x' }, from, 1)).toBeNull();
    expect(externalRequest({ type: 'gital-search', title: ' ' }, from, 1)).toBeNull();
    expect(externalRequest({ type: 'gital-search', title: 'x'.repeat(301) }, from, 1)).toBeNull();
    expect(externalRequest({ type: 'gital-search', title: 5 }, from, 1)).toBeNull();
  });
});

it('lets a web page start a search and nothing else', () => {
  const ext = 'chrome-extension://abc/';
  expect(admitted('start-search', 'https://a.com/', ext)).toBe(true);
  for (const type of ['fetch-via-tab', 'read-active-product', 'check-tracked-now', 'full-search', 'parse-product'])
    expect([admitted(type, 'https://a.com/', ext), admitted(type, undefined, ext), admitted(type, `${ext}x.html`, ext)]).toEqual([false, false, true]);
});
