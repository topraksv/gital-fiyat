import { DISCRIMINATORS } from '../dictionaries/phrases.ts';
import { extractIdentity } from '../identity/extract.ts';
import type { Attributes, Identity } from '../identity/types.ts';
import { brandRelation, kindRelation, typeRelation } from '../matching/compare.ts';
import { decide, writes } from '../matching/decide.ts';
import { cheapOutliers } from './relevance.ts';
import type { ScoredOffer } from './types.ts';

/**
 * Typed text names a kind or a line, not one item (docs/SPEC.md 1.3): the search lists the models it finds, one
 * row each, and a row opens the exact search for that model. A row is a listing and every listing that is the same
 * product or its other option (`decide`, as in a search for that listing); the text itself is never the searched
 * product, because a type alone makes every listing of it look like "the same" (measured on the 2026-11-29 run:
 * twenty bedding sets, a filter coffee machine for "kapsül kahve makinesi").
 */

/** Text that names no kind, brand or model ("hediye", "kırmızı") would only list whatever the stores show. */
export function namesAProduct(text: string): boolean {
  const id = extractIdentity({ title: text });
  return Boolean(id.productType || id.brand || id.nameTokens.length);
}

/** Rows shown: the models most stores sell. More is a list nobody reads. */
export const MODEL_ROWS = 12;

export interface ModelRow {
  /** Its shortest title: the fewest options and the least sales copy. */
  readonly title: string;
  /** The listing a tap searches for. */
  readonly representative: ScoredOffer;
  /** Its cheapest price, once listings far under the rest were left out. */
  readonly cheapest: ScoredOffer;
  readonly stores: number;
  readonly offers: number;
}

/** Options the text writes ("256 gb", "siyah") hold a row to them; one it leaves out holds nothing. */
function keepsOptions(text: Identity, id: Identity): boolean {
  for (const key of Object.keys(text.attributes) as (keyof Attributes)[]) {
    const want = text.attributes[key];
    const have = id.attributes[key];
    if (want === undefined || have === undefined) continue;
    if (key === 'specs') {
      // Counted features both write: "çift kişilik" is not "tek kişilik".
      const w = want as Readonly<Record<string, number>>;
      const h = have as Readonly<Record<string, number>>;
      if (Object.keys(w).some((k) => h[k] !== undefined && h[k] !== w[k])) return false;
    } else if (typeof want !== 'object' && want !== have) return false;
  }
  // A used or refurbished listing is an option of a model, not one to list; its exact search shows it.
  if (text.condition === 'new' && id.condition !== 'new') return false;
  return !(text.color?.family && id.color?.family && text.color.family !== id.color.family);
}

/** A listing the text could mean: its kind, its brand when one is written, every model word it writes. */
function named(text: Identity, id: Identity): boolean {
  // A part is not a model of the kind, unless the text names a part or an accessory itself ("anker powerbank").
  if (id.isAccessory !== text.isAccessory) return false;
  if (text.brand && brandRelation(text, id).rel !== 'same') return false;
  if (text.productType) {
    const type = typeRelation(text, id);
    if (type !== 'same' && !(type === 'related' && kindRelation(text, id) === 'same')) return false;
  }
  if (!text.nameTokens.every((t) => writes(id, t))) return false;
  // A model the text names is not its bigger edition: "iPhone 16 Pro" is not "iPhone 16 Pro Max".
  if (text.nameTokens.length && id.nameTokens.some((t) => DISCRIMINATORS.has(t) && !text.nameTokens.includes(t))) return false;
  return keepsOptions(text, id);
}

export function modelRows(text: Identity, scored: readonly ScoredOffer[]): ModelRow[] {
  const groups: ScoredOffer[][] = [];
  for (const s of scored.filter((x) => named(text, x.identity))) {
    const group = groups.find((g) => {
      const group_ = decide((g[0] as ScoredOffer).identity, s.identity).group;
      return group_ === 'same' || group_ === 'variant';
    });
    if (group) group.push(s);
    else groups.push([s]);
  }
  const rows = groups.map((group) => {
    const cheap = new Set(cheapOutliers(group, null));
    const priced = group.filter((s) => s.netPrice !== null && !cheap.has(s)).sort((a, b) => (a.netPrice as number) - (b.netPrice as number));
    const representative = [...group].sort((a, b) => a.offer.title.length - b.offer.title.length)[0] as ScoredOffer;
    return {
      title: representative.offer.title,
      representative,
      cheapest: priced[0] ?? representative,
      stores: new Set(group.map((s) => s.offer.seller ?? s.offer.sourceName)).size,
      offers: group.length,
    };
  });
  return rows
    .filter((r) => r.cheapest.netPrice !== null)
    .sort((a, b) => b.stores - a.stores || b.offers - a.offers || (a.cheapest.netPrice as number) - (b.cheapest.netPrice as number))
    .slice(0, MODEL_ROWS);
}
