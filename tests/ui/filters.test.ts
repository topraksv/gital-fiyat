import { describe, expect, it } from 'vitest';
import type { ScoredOffer } from '../../src/domain/index.ts';
import { DEFAULT_FILTERS, emptyText, filterResults } from '../../src/ui/filters.ts';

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
