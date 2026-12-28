import { describe, expect, it } from 'vitest';
import type { ScoredOffer } from '../../src/domain/index.ts';
import { DEFAULT_FILTERS, droppedSince, emptyText, filterResults } from '../../src/ui/filters.ts';

type Identity = { sponsored?: boolean; condition?: string; warranty?: string };
const offer = (band: string, identity: Identity = {}): ScoredOffer =>
  ({ match: { band }, identity: { sponsored: false, condition: 'new', warranty: 'official', ...identity } }) as unknown as ScoredOffer;

describe('the panel filters', () => {
  it('hide sponsored, used and unofficial offers only when asked', () => {
    const all = [offer('same'), offer('same', { sponsored: true }), offer('near', { condition: 'used' }), offer('weak', { warranty: 'importer' }), offer('similar', { warranty: 'none' })];
    const kept = (patch: Partial<typeof DEFAULT_FILTERS>) => filterResults(all, { ...DEFAULT_FILTERS, ...patch }).map((o) => all.indexOf(o));
    expect(kept({})).toEqual([0, 1, 2, 3, 4]);
    expect(kept({ hideSponsored: true })).toEqual([0, 2, 3, 4]);
    expect(kept({ onlyNew: true })).toEqual([0, 1, 3, 4]);
    expect(kept({ warranty: 'official' })).toEqual([0, 1, 2]);
    expect(kept({ warranty: 'no-importer' })).toEqual([0, 1, 2, 4]);
  });

  it('say "not sold" only when no store hid, filtered or failed to give a listing', () => {
    const ok = [{ state: 'ok' as const }];
    expect(emptyText([offer('near')], ok)).toMatch(/^Seçili filtreye/);
    expect(emptyText([offer('unrelated'), offer('unrelated')], ok)).toBe('2 ilan bulundu ama hiçbiri bu ürünle ilgili görünmüyor.');
    expect(emptyText([], [{ state: 'error' }, { state: 'blocked' }, { state: 'disabled' }])).toMatch(/^Mağazalara ulaşılamadı/);
    expect(emptyText([], [{ state: 'error' }, { state: 'empty' }])).toBe('Bu ürün mağazalarda bulunamadı.');
    expect(emptyText([], [{ state: 'disabled' }]), 'no store tried').toBe('Bu ürün mağazalarda bulunamadı.');
  });
});

describe('a tracked price', () => {
  it('has dropped only when it is lower than what the last visit saw, and from that price', () => {
    const prices = (...best: number[]) => best.map((one, i) => ({ at: (i + 1) * 10, best: one }));
    expect(droppedSince(prices(100, 90), 15)).toBe(100);
    expect(droppedSince(prices(120, 100, 95, 90), 25), 'measured twice since').toBe(100);
    expect(droppedSince(prices(100, 90), 20), 'seen already').toBeNull();
    expect(droppedSince(prices(100, 90, 90), 25), 'checked again, unchanged').toBeNull();
    expect(droppedSince(prices(100, 110), 15), 'a rise').toBeNull();
    expect(droppedSince(prices(100, 90), null), 'never visited').toBeNull();
    expect(droppedSince(prices(100, 90), 5), 'tracked since that visit').toBeNull();
    expect(droppedSince([], 5)).toBeNull();
  });
});
