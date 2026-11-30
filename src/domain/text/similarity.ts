import { contentWeight, stemTr } from '../dictionaries/descriptors.ts';

/** True when two words differ by at most one letter (typos: "airfryer" / "airfyer"). */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Compact form of a code: "hd9650/90" → "hd965090", "079136-01" → "7913601" (leading zeros dropped). */
export const compactCode = (t: string): string => t.replace(/[-/.]/g, '').replace(/^0+(?=\d)/, '');

/**
 * The model number inside a code: its longest digit run (3+ digits) and the letters right before it.
 * "MQ7025X" → mq/7025, "S-2574-G" → s/2574, "BHD500/10" → bhd/500, "10-08266-058" → /08266.
 */
function codeCore(t: string): { prefix: string; digits: string } | null {
  let best: RegExpExecArray | null = null;
  for (const m of t.matchAll(/([a-z]*)(\d+)/g)) {
    if (!best || (m[2]?.length ?? 0) > (best[2]?.length ?? 0)) best = m as unknown as RegExpExecArray;
  }
  if (!best || (best[2]?.length ?? 0) < 3) return null;
  return { prefix: best[1] ?? '', digits: best[2] ?? '' };
}

/** Two spellings of one model number: same digits, same letters before them (or none on one side). */
export function sameModelNumber(a: string, b: string): boolean {
  const x = codeCore(a);
  const y = codeCore(b);
  if (!x || !y || x.digits !== y.digits) return false;
  return x.prefix === y.prefix || x.prefix === '' || y.prefix === '';
}

/** Endings that keep a code the same product: a color or region suffix ("65oled760/12", "27gx700a-b"). */
const SAME_CODE_REST = /^(?:\d{1,3}|[a-z]{1,3}|[a-z]\d{1,2})$/;
const MODEL_SUFFIX = new Set(['ti', 'se', 'fe', 'xl', 's', 'e', 'i', 'x', 'g', 'u']);

/** True when two codes name the same product: equal, or one is the other with a color/region suffix. */
export function sameCode(a: string, b: string): boolean {
  const x = compactCode(a);
  const y = compactCode(b);
  if (x === y) return true;
  const [short, long, longRaw] = x.length <= y.length ? [x, y, b] : [y, x, a];
  // A five-character code counts when it mixes letters and digits ("50P7L" in "50P7Lgtv").
  const enough = short.length >= 6 || (short.length === 5 && /[a-z]/.test(short) && /\d/.test(short));
  if (!enough || !long.startsWith(short)) return false;
  const rest = long.slice(short.length);
  // A digit run on after a model code that ends in one makes another number ("OK004" / "OK0047"); written apart
  // it is a colour's ("OK004-54"), and a plain article number takes a colour's digits ("856659" / "856659000").
  if (/[a-z]/.test(short) && /\d$/.test(short) && /^\d/.test(rest) && longRaw.toLowerCase().split(/[^a-z0-9]+/)[0] !== short) return false;
  return SAME_CODE_REST.test(rest) && !MODEL_SUFFIX.has(rest);
}

/**
 * True when two title words are the same word: equal, the same Turkish stem (kova / kovası,
 * kulaklık / kulaklığı), one typo apart (5+ letters), or the same code with a suffix.
 */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  // "N&D" = "ND".
  if ((a.includes('&') || b.includes('&')) && a.replace(/&/g, '') === b.replace(/&/g, '')) return true;
  const da = /\d/.test(a);
  const db = /\d/.test(b);
  if (da || db) return da && db && ((a.length >= 6 && b.length >= 6 && sameCode(a, b)) || sameModelNumber(a, b));
  const sa = stemTr(a);
  const sb = stemTr(b);
  if (sa === sb || sa === b || a === sb) return true;
  // "P.Shuttle" = "Powershuttle": an abbreviated first part.
  const short = /^([a-z]{1,2})\.([a-z]{3,})$/;
  const ma = short.exec(a);
  const mb = short.exec(b);
  if (ma && b.length > a.length && b.startsWith(ma[1] ?? '') && b.endsWith(ma[2] ?? '')) return true;
  if (mb && a.length > b.length && a.startsWith(mb[1] ?? '') && a.endsWith(mb[2] ?? '')) return true;
  // "Somonlu" = "Somon": the -li/-lu (with) form of the same word.
  if (WITH_SUFFIX.test(a) && a.length - 2 >= 4 && (a.slice(0, -2) === b || a.slice(0, -2) === sb)) return true;
  if (WITH_SUFFIX.test(b) && b.length - 2 >= 4 && (b.slice(0, -2) === a || b.slice(0, -2) === sa)) return true;
  return a.length >= 5 && b.length >= 5 && withinOneEdit(a, b);
}

const WITH_SUFFIX = /(?:li|lu)$/;

/**
 * Joins two adjacent words of one title when the other title writes them as one ("air fryer" /
 * "airfryer", "power shuttle" / "powershuttle"), so both are compared as one word.
 */
export function alignJoins(a: readonly string[], b: readonly string[]): [string[], string[]] {
  const join = (list: readonly string[], other: ReadonlySet<string>): string[] => {
    const out: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i] ?? '';
      const next = list[i + 1];
      if (next !== undefined && !other.has(t) && other.has(t + next)) {
        out.push(t + next);
        i++;
      } else out.push(t);
    }
    return out;
  };
  return [join(a, new Set(b)), join(b, new Set(a))];
}

export interface ContentMatch {
  /** Weighted share of the searched title's words found in the candidate, 0-1. */
  readonly recall: number;
  /** Weighted share of the candidate's words found in the searched title, 0-1. */
  readonly precision: number;
  readonly f1: number;
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

/**
 * Compares two whole titles word by word (brand, colors, sizes and units already removed). Words are
 * weighted by what they say: model names and numbers most, product-type words next, descriptions
 * less, marketing words hardly at all (see contentWeight).
 */
export function contentSimilarity(
  ref: readonly string[],
  cand: readonly string[],
  refTail: ReadonlySet<string> = new Set(),
  candTail: ReadonlySet<string> = new Set(),
  /** Weight both sides already share outside these words (same type, same brand). */
  prior = 0,
): ContentMatch {
  const missing = ref.filter((t) => !cand.some((u) => sameWord(t, u)));
  const extra = cand.filter((u) => !ref.some((t) => sameWord(t, u)));
  // Words in a feature list after the model part count a third.
  const weigh = (tail: ReadonlySet<string>) => (list: readonly string[]) =>
    list.reduce((s, t) => s + contentWeight(t) * (tail.has(t) ? TAIL_FACTOR : 1), 0);
  const refWeight = weigh(refTail);
  const candWeight = weigh(candTail);
  const refTotal = refWeight(ref) + prior;
  const candTotal = candWeight(cand) + prior;
  // Nothing left to compare on one side (everything was type, brand, color or size): no contradiction.
  const recall = refTotal ? 1 - refWeight(missing) / refTotal : 1;
  const precision = candTotal ? 1 - candWeight(extra) / candTotal : 1;
  const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  return { recall, precision, f1, missing, extra };
}

const TAIL_FACTOR = 0.35;
