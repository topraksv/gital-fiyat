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

export const BAND_ORDER: readonly Band[] = ['same', 'near', 'similar', 'weak', 'unrelated'];

export const BAND_LABEL: Readonly<Record<Band, string>> = {
  same: 'Birebir aynı',
  near: 'Neredeyse aynı',
  similar: 'Benzer ürün',
  weak: 'Az benzer',
  unrelated: 'İlgisiz',
};
