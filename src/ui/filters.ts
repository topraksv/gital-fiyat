// Which offers the panel lists and what it says when it lists none: decisions, kept apart from the markup.
import type { ScoredOffer, SourceStatus } from '../domain/index.ts';

export interface Filters {
  readonly warranty: 'all' | 'official' | 'no-importer';
  readonly hideSponsored: boolean;
  readonly onlyNew: boolean;
}

export const DEFAULT_FILTERS: Filters = { warranty: 'all', hideSponsored: false, onlyNew: false };

/** An offer one of the panel's groups shows: every band but unrelated. */
export const listed = (s: ScoredOffer): boolean => s.match.band !== 'unrelated';

/** Why the list is empty: "not sold" is said only when no store hid, filtered or failed to give a listing. */
export function emptyText(all: readonly ScoredOffer[], sources: readonly Pick<SourceStatus, 'state'>[]): string {
  if (all.some(listed)) return 'Seçili filtreye uyan ilan yok; filtreyi kaldırınca görünürler.';
  if (all.length) return `${all.length} ilan bulundu ama hiçbiri bu ürünle ilgili görünmüyor.`;
  const tried = sources.filter((s) => s.state !== 'disabled');
  if (tried.length && tried.every((s) => s.state === 'error' || s.state === 'blocked')) return 'Mağazalara ulaşılamadı. Bağlantını kontrol edip yeniden ara.';
  return 'Bu ürün mağazalarda bulunamadı.';
}

export function filterResults(results: readonly ScoredOffer[], f: Filters): ScoredOffer[] {
  return results.filter((s) => {
    if (f.hideSponsored && s.identity.sponsored) return false;
    if (f.onlyNew && s.identity.condition !== 'new') return false;
    if (f.warranty === 'official' && s.identity.warranty !== 'official') return false;
    if (f.warranty === 'no-importer' && s.identity.warranty === 'importer') return false;
    return true;
  });
}

/** The price that stood when its screen was last looked at (`seen`), if the last measured one is under it. */
export function droppedSince(history: readonly { readonly at: number; readonly best: number }[], seen: number | null): number | null {
  const before = seen === null ? undefined : history.filter((p) => p.at <= seen).at(-1);
  return before !== undefined && history.at(-1)!.best < before.best ? before.best : null;
}
