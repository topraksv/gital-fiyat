import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import { formatPrice, h, safeUrl, timeAgo } from '../../src/ui/dom.ts';
import { say } from '../../src/ui/parts.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('h', () => {
  it('sets a third-party title as text, never as markup, and writes only the attributes it is given', () => {
    vi.stubGlobal('document', parseHTML('<html><body></body></html>').document);
    const title = '<img src=x onerror="alert(1)">';
    const el = h('a', { href: 'https://shop.example/', title: null, rel: undefined, hidden: false, draggable: true, tabindex: 0 }, title, 3, null, undefined, false, h('br'));
    expect(el.querySelector('img'), 'the title is not parsed').toBeNull();
    expect(el.textContent).toBe(`${title}3`);
    expect(el.childNodes).toHaveLength(3);
    expect(el.getAttributeNames().sort()).toEqual(['draggable', 'href', 'tabindex']);
    expect([el.getAttribute('draggable'), el.getAttribute('tabindex')]).toEqual(['', '0']);
  });
});

describe('the undo bars', () => {
  it('offer one undo for each removed item: a newer removal closes the older bar', () => {
    const { document, HTMLElement } = parseHTML('<html><body></body></html>');
    HTMLElement.prototype.getAnimations = () => [];
    vi.stubGlobal('document', document);
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '0' }));
    const pile = h('div');
    for (const of of ['tracked x', 'basket x', 'tracked y', 'tracked x']) say(pile, of, () => Promise.resolve(), of);
    expect(Array.from(pile.children, (bar) => bar.hasAttribute('data-leaving'))).toEqual([true, false, false, false]);
  });
});

describe('the text helpers', () => {
  it('renders only http(s) links as links', () => {
    expect(['https://a.example/x', 'http://a.example/', 'javascript:alert(1)', 'not a url'].map(safeUrl)).toEqual(['https://a.example/x', 'http://a.example/', null, null]);
  });

  it('writes a missing price as a dash and a time as minutes, hours or days ago', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatPrice(1250)).toMatch(/^1\.250 TL$/);
    vi.useFakeTimers({ now: Date.parse('2026-12-17T12:00:00Z') });
    const ago = (minutes: number) => timeAgo(new Date(Date.now() - minutes * 60_000).toISOString());
    expect([timeAgo(null), timeAgo('garbage'), ago(0.2), ago(5), ago(59.4), ago(60 * 47), ago(60 * 48)]).toEqual([
      null, null, 'az önce', '5 dk önce', '59 dk önce', '47 sa önce', '2 gün önce',
    ]);
  });
});
