import type { CategoryId } from '../dictionaries/categories.ts';

/** Fields that distinguish options of the same product. */
export type VariantField =
  | 'color'
  | 'storageGb'
  | 'ramGb'
  | 'screenInch'
  | 'dimensions'
  | 'caseMm'
  | 'size'
  | 'volumeMl'
  | 'capacityLt'
  | 'capacityKg'
  | 'lengthCm';

/** Fields whose difference means a different product. */
export type KeySpec = 'screenInch' | 'capacityKg' | 'capacityLt' | 'gender' | 'size';

export interface CategoryProfile {
  /** Similarity points lost when that option differs (searched 256 GB, candidate 512 GB). */
  readonly variantPenalty: Readonly<Partial<Record<VariantField, number>>>;
  readonly keySpecs: readonly KeySpec[];
  /** Whether words like Pro/Max/Mini/Mid separate models in this category. */
  readonly discriminators: boolean;
  /** Whether a different material (metal ↔ plastic) makes a different product. */
  readonly materials: boolean;
}

const profile = (
  variantPenalty: CategoryProfile['variantPenalty'],
  keySpecs: readonly KeySpec[] = [],
  discriminators = true,
  materials = false,
): CategoryProfile => ({ variantPenalty, keySpecs, discriminators, materials });

/**
 * A penalty says how much the buyer loses by taking that option instead of the searched one. Every
 * penalty is at least 6 points so that any difference leaves "Birebir aynı" (95+). A different phone
 * color barely matters (−7); a different shoe size makes it unusable for this buyer (−15).
 */
const DEFAULT_PROFILE = profile(
  { color: 10, storageGb: 15, ramGb: 8, dimensions: 12, size: 15, volumeMl: 12, capacityLt: 12, capacityKg: 12, lengthCm: 12 },
  [],
  true,
  true,
);
const HOME_LIKE = profile({ color: 10, dimensions: 12, capacityLt: 12, volumeMl: 10, size: 12, lengthCm: 12 }, [], false, true);

export const PROFILES: Readonly<Partial<Record<CategoryId, CategoryProfile>>> = {
  phone: profile({ color: 7, storageGb: 15, ramGb: 8 }, ['screenInch']),
  tablet: profile({ color: 7, storageGb: 15, ramGb: 8 }, ['screenInch']),
  laptop: profile({ color: 7, ramGb: 10, storageGb: 10 }, ['screenInch']),
  desktop: profile({ color: 7, ramGb: 10, storageGb: 10 }),
  monitor: profile({ color: 7 }, ['screenInch']),
  tv: profile({ screenInch: 12 }),
  audio: profile({ color: 8 }),
  wearable: profile({ color: 8, caseMm: 10 }),
  console: profile({ color: 7, storageGb: 12 }),
  camera: profile({ color: 7 }),
  'computer-parts': profile({ color: 7, storageGb: 15, ramGb: 15 }),
  'large-appliance': profile({ color: 7 }, ['capacityKg', 'capacityLt']),
  'small-appliance': profile({ color: 8, volumeMl: 10, capacityLt: 10 }),
  kitchen: profile({ color: 10, dimensions: 12, volumeMl: 10, capacityLt: 12, lengthCm: 12 }, [], false, true),
  furniture: HOME_LIKE,
  textile: HOME_LIKE,
  home: HOME_LIKE,
  outdoor: HOME_LIKE,
  sports: profile({ color: 10, dimensions: 12, size: 12 }),
  clothing: profile({ color: 12, size: 15 }, ['gender'], false, true),
  shoes: profile({ color: 12, size: 15 }, ['gender'], true, true),
  bag: profile({ color: 10, dimensions: 10, capacityLt: 10, size: 12 }, [], false, true),
  jewelry: profile({ color: 10, size: 10 }, [], false),
  beauty: profile({ color: 10, volumeMl: 12 }, [], false),
  pet: profile({ color: 8, capacityKg: 10 }, [], false),
  // A diaper or clothing size another baby cannot wear is another product.
  baby: profile({ color: 10 }, ['size'], true, true),
  toy: profile({ color: 8 }),
  accessory: profile({ color: 8 }),
};

export function profileFor(category: CategoryId | null): CategoryProfile {
  return (category && PROFILES[category]) || DEFAULT_PROFILE;
}

/** Offer-level penalties: they apply to every category. */
export const OFFER_PENALTY = {
  warrantyImporter: 10,
  warrantyForeign: 12,
  warrantyNone: 15,
  refurbished: 20,
  display: 10,
  used: 25,
  /** Candidate is new while the searched product is not: better, but not the same offer. */
  betterCondition: 8,
  packDiffers: 8,
  /** Same physical product sold under another brand label. */
  rebrand: 6,
  /** Brand and type match but the title has no model name to confirm it. */
  unconfirmedModel: 8,
  /** Words of the searched title missing from a same-product candidate (generic products). */
  partlyDescribed: 6,
  /** Photos clearly differ while the titles alone say "same" (generic products). */
  imageDiffers: 10,
  /** A counted feature differs ("16 vites" ↔ "21 vites", "8 telli" ↔ "10 telli"). */
  specDiffers: 12,
  /** One is a refill pack. */
  refill: 8,
  /** The candidate does not write the color or (electronics) the warranty the searched one has. */
  unstated: 6,
  /** A size or cut word only one model name has ("Kısa", "Büyük"). */
  cutDiffers: 8,
} as const;

/** Same-product similarity never falls below this, so it always ranks above other products. */
export const SAME_PRODUCT_FLOOR = 75;
/** A different product of the same kind tops out here. */
export const DIFFERENT_PRODUCT_CAP = 74;
/** A product from another category group. */
export const OTHER_GROUP_CAP = 44;
/** An accessory compared with a product (or the other way round). */
export const ACCESSORY_CAP = 30;

/** Image fingerprints this close (0-1) are the same photo. */
export const SAME_IMAGE = 0.9;
/** Image fingerprints this far apart are clearly different photos. */
export const DIFFERENT_IMAGE = 0.62;

/**
 * Evidence needed for "same product" without a shared code (see compare.ts):
 * - model words all present and at least half of the searched title's weight found;
 * - no model words (generic products): most of the searched title found in the candidate and most of
 *   the candidate's words in the searched title.
 */
export const SAME_EVIDENCE = {
  /** Share of the searched title found when every model word matches. */
  withModel: 0.45,
  /** Same, when a comparison site grouped the offer under the searched product. */
  grouped: 0.4,
  /** Model words all present and strong (a number among two or more words): less of the title is needed. */
  withStrongModel: 0.35,
  generic: { recall: 0.8, precision: 0.45 },
  /** Same, when both titles name the same brand. */
  genericSameBrand: { recall: 0.7, precision: 0.35 },
  /**
   * A searched title that says this little beyond brand, type, color and size ("Plaj Şemsiyesi Mavi
   * 200 cm") cannot confirm a product by words alone.
   */
  thinTitle: 0.6,
  /**
   * Both titles write this much of their own (words the other lacks, marketing aside): they describe
   * different variants ("Somonlu Kısır" ↔ "Tavuklu Yavru").
   */
  bothAdd: 1.2,
  /** A generic match this close is a copy of the same listing text: no "unconfirmed" penalty. */
  verbatim: { recall: 0.92, precision: 0.8 },
  /** Types disagree (detection noise) but the titles agree this much. */
  typeOverride: 0.88,
} as const;
