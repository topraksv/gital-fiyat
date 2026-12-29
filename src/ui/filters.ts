// Which offers the panel lists and what it says when it lists none: decisions, kept apart from the markup.
import type { TrackedItem } from '../data/store.ts';
import { quotable, type ScoredOffer, type SourceStatus } from '../domain/index.ts';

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

/** The cheaper "Aynı" offers `quotable` passes over: the list opens with them, so the best price says why it is not the lowest. */
export function passedOver(results: readonly ScoredOffer[]): string | null {
  const best = quotable(results)[0]?.netPrice ?? 0;
  const cheaper = results.filter((s) => s.match.band === 'same' && s.netPrice !== null && s.netPrice < best);
  const missing = new Set(cheaper.flatMap((s) => s.match.reasons.map((r) => r.code).filter((code) => code.endsWith('-unstated'))));
  return cheaper.length ? `${cheaper.length} ilan daha ucuz, ${[...missing].join() === 'warranty-unstated' ? 'garantisi yazmıyor' : 'bilgisi eksik'}` : null;
}

/**
 * The price that stood when the list was last looked at (`seen`), if the item was in it then and is under that price
 * now: both the last one measured, which a sold-out listing can hold, and the one the row shows (`best`).
 */
export function droppedSince({ history, best, createdAt }: Pick<TrackedItem, 'history' | 'best' | 'createdAt'>, seen: number | null): number | null {
  // An item brings the history of its searches along; of that its row has shown only the last.
  const first = history.filter((p) => p.at <= createdAt).at(-1) ?? history[0];
  const before = seen === null ? undefined : history.filter((p) => p.at >= first!.at && p.at <= seen).at(-1);
  return before !== undefined && best !== null && Math.max(best, history.at(-1)!.best) < before.best ? before.best : null;
}
