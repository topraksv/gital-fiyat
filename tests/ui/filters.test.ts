import { describe, expect, it } from 'vitest';
import type { ScoredOffer } from '../../src/domain/index.ts';
import { DEFAULT_FILTERS, droppedSince, emptyText, filterResults, passedOver } from '../../src/ui/filters.ts';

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

describe('the best price', () => {
  it('says how many "Aynı" offers are cheaper, and names the warranty only when nothing else is missing', () => {
    const priced = (netPrice: number | null, band: string, ...unstated: string[]) =>
      ({ netPrice, match: { band, confidence: unstated.length ? 'medium' : 'high', reasons: ['family', ...unstated.map((axis) => `${axis}-unstated`)].map((code) => ({ code })) } }) as unknown as ScoredOffer;
    const best = priced(100, 'same');
    const beside = [best, priced(100, 'same', 'warranty'), priced(120, 'same', 'colour'), priced(null, 'same', 'colour'), priced(70, 'near', 'colour')];
    expect(passedOver([priced(80, 'same', 'warranty'), priced(90, 'same', 'warranty'), ...beside])).toBe('2 ilan daha ucuz, garantisi yazmıyor');
    expect(passedOver([priced(80, 'same', 'warranty'), priced(90, 'same', 'colour'), best])).toBe('2 ilan daha ucuz, bilgisi eksik');
    expect(passedOver([priced(80, 'same', 'colour', 'warranty'), best])).toBe('1 ilan daha ucuz, bilgisi eksik');
    expect(passedOver(beside), 'none is cheaper').toBeNull();
    expect(passedOver([priced(80, 'same', 'warranty'), priced(90, 'same', 'warranty')]), 'the cheapest is the one quoted').toBeNull();
    expect(passedOver([])).toBeNull();
  });
});

describe('a tracked price', () => {
  it('has dropped only when it is lower than what the last visit saw, and from that price', () => {
    const item = (...prices: number[]) => ({ history: prices.map((best, i) => ({ at: (i + 1) * 10, best, store: 'A' })), best: prices.at(-1) ?? null, createdAt: 0 });
    expect(droppedSince(item(100, 90), 15)).toBe(100);
    expect(droppedSince(item(120, 100, 95, 90), 25), 'measured twice since').toBe(100);
    expect(droppedSince(item(100, 90), 20), 'seen already').toBeNull();
    expect(droppedSince(item(100, 90, 90), 25), 'checked again, unchanged').toBeNull();
    expect(droppedSince(item(100, 110), 15), 'a rise').toBeNull();
    expect(droppedSince(item(100, 90), null), 'never visited').toBeNull();
    expect(droppedSince(item(100, 90), 5), 'tracked since that visit').toBeNull();
    expect(droppedSince(item(), 5)).toBeNull();
    expect([103, 100, null].map((best) => droppedSince({ ...item(100, 97), best }, 15)), 'the lowest listing is sold out, the price shown is not lower').toEqual([null, null, null]);
    expect(droppedSince({ ...item(100), best: 97 }, 15), 'shown lower, measured no lower').toBeNull();
    expect(droppedSince({ ...item(100, 90), createdAt: 20 }, 15), "tracked since that visit, with its searches' history").toBeNull();
    expect(droppedSince({ ...item(100, 90, 80), createdAt: 20 }, 25), 'seen since it was tracked').toBe(90);
  });
});
