/** A measure as Turkish writes it: "7,5 ml", never "7.5 ml", which reads as seven thousand five hundred. */
export const decimal = (value: number | string): string => String(value).replaceAll('.', ',');

/**
 * Parses Turkish formatted prices: "98.499,00 TL" → 98499, "₺1.299,90" → 1299.9, "105999" → 105999.
 * Returns null for anything that is not a positive number.
 */
export function parseTrPrice(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? input : null;
  const m = input.replace(/[\u00a0\u202f]/g, ' ').match(/\d[\d.,\s]*/);
  if (!m) return null;
  let s = m[0].replace(/\s/g, '').replace(/[.,]+$/, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = s.length - lastComma - 1;
    s = decimals === 3 ? s.replace(/,/g, '') : s.replace(/,/g, '.');
  } else if (lastDot >= 0) {
    const groups = s.split('.');
    if (groups.slice(1).every((g) => g.length === 3)) s = groups.join('');
  }
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** All "<number> TL" / "₺<number>" amounts in a text, in order of appearance. */
export function findTrPrices(text: string): number[] {
  const out: number[] = [];
  const re = /(?:₺\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:TL|₺))/gi;
  for (const m of text.matchAll(re)) {
    const v = parseTrPrice(m[1] ?? m[2]);
    if (v !== null) out.push(v);
  }
  return out;
}
