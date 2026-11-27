/**
 * Similarity bands, by percentage:
 * same      95-100  "Birebir aynı": the product searched for; prices are compared here
 * near      75-94   "Neredeyse aynı": same product with an option (color, size, capacity, warranty,
 *                   condition) or a model that cannot be confirmed from the title
 * similar   45-74   "Benzer ürün": a different product that could replace it
 * weak       1-44   "Az benzer": shares little (other categories, accessories)
 * unrelated     0
 */
export type Band = 'same' | 'near' | 'similar' | 'weak' | 'unrelated';

export const BAND_MIN: Readonly<Record<Exclude<Band, 'unrelated'>, number>> = {
  same: 95,
  near: 75,
  similar: 45,
  weak: 1,
};

export const BAND_ORDER: readonly Band[] = ['same', 'near', 'similar', 'weak', 'unrelated'];

export const BAND_LABEL: Readonly<Record<Band, string>> = {
  same: 'Birebir aynı',
  near: 'Neredeyse aynı',
  similar: 'Benzer ürün',
  weak: 'Az benzer',
  unrelated: 'İlgisiz',
};

export function bandFor(score: number): Band {
  if (score >= BAND_MIN.same) return 'same';
  if (score >= BAND_MIN.near) return 'near';
  if (score >= BAND_MIN.similar) return 'similar';
  if (score >= BAND_MIN.weak) return 'weak';
  return 'unrelated';
}
