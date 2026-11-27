import type { Codes, ModelCode } from './types.ts';

/** Returns the GTIN padded to 14 digits if it has a valid length and check digit. */
export function normalizeGtin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  if (!/[1-9]/.test(digits)) return null;
  return gtinCheckDigitOk(digits) ? digits.padStart(14, '0') : null;
}

function gtinCheckDigitOk(digits: string): boolean {
  const nums = [...digits].map(Number);
  const check = nums.pop();
  let sum = 0;
  nums.reverse().forEach((n, i) => {
    sum += n * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

/** Apple part number, e.g. MG8H4TU/A: "MG8H4" = model+color+capacity, "TU" = Türkiye. */
export function matchAppleCode(text: string): ModelCode | null {
  const m = /(?<![A-Z0-9])([A-Z][A-Z0-9]{3}[0-9])([A-Z]{1,2})\/A(?![A-Z0-9])/.exec(text.toUpperCase());
  if (!m?.[1] || !m[2]) return null;
  return { scheme: 'apple', base: m[1], variant: null, region: m[2], raw: m[0] };
}

/** Samsung model code, e.g. SM-S928BZKDTUR: "S928B" = model, "ZKD" = color/storage, "TUR" = region. */
export function matchSamsungCode(text: string): ModelCode | null {
  const m = /(?<![A-Z0-9])SM-([A-Z]\d{3,4}[A-Z]?)(?:\/[A-Z]{1,3})?([A-Z0-9]{0,6})(?![A-Z0-9])/.exec(text.toUpperCase());
  if (!m?.[1]) return null;
  const rest = m[2] ?? '';
  return {
    scheme: 'samsung',
    base: m[1],
    variant: rest.slice(0, 3) || null,
    region: rest.slice(3) || null,
    raw: m[0],
  };
}

/** Shoe/clothing style code, e.g. XX1234-100: "XX1234" = style, "100" = color code. */
export function matchStyleCode(text: string): ModelCode | null {
  const m = /(?<![A-Z0-9])([A-Z]{2}\d{4})-(\d{3})(?![A-Z0-9])/.exec(text.toUpperCase());
  if (!m?.[1] || !m[2]) return null;
  return { scheme: 'style', base: m[1], variant: m[2], region: null, raw: m[0] };
}

/** IKEA article number written as 123.456.78. */
export function matchIkeaNumber(text: string): string | null {
  const m = /(?<!\d)(\d{3})\.(\d{3})\.(\d{2})(?!\d)/.exec(text);
  return m ? `${m[1]}${m[2]}${m[3]}` : null;
}

export function extractCodes(
  title: string,
  fields: { readonly gtin?: string | null; readonly mpn?: string | null; readonly sku?: string | null },
): Codes {
  const text = [fields.mpn, title].filter(Boolean).join(' ');
  const skuDigits = (fields.sku ?? '').replace(/\D/g, '');
  const skuGtin = skuDigits.length === 12 || skuDigits.length === 13 ? normalizeGtin(skuDigits) : null;
  return {
    gtin: normalizeGtin(fields.gtin) ?? skuGtin,
    apple: matchAppleCode(text),
    samsung: matchSamsungCode(text),
    style: matchStyleCode(text),
    ikea: matchIkeaNumber([text, fields.sku].filter(Boolean).join(' ')),
  };
}
