import type { CategoryId, ProductType } from '../dictionaries/categories.ts';

export type { CategoryId, ProductType };

/** Warranty class of an offer. Official (distributor) and importer warranties are never merged. */
export type Warranty = 'official' | 'importer' | 'foreign' | 'none' | 'unknown';

export type Condition = 'new' | 'refurbished' | 'display' | 'used';

/** What a source tells us about one listing. Only `title` is required. */
export interface ListingInput {
  readonly title: string;
  readonly brand?: string | null;
  readonly gtin?: string | null;
  readonly mpn?: string | null;
  readonly sku?: string | null;
  /** Breadcrumb or category text from the source ("Ev Tekstili > Halılar > Yolluklar"). */
  readonly category?: string | null;
  readonly color?: string | null;
  readonly price?: number | null;
  readonly sponsored?: boolean;
  /** 64-bit difference hash of the main image (background trimmed), 16 hex characters. */
  readonly imageHash?: string | null;
  /** Color family of the product in the main image ("blue"), when it is clear. */
  readonly imageColor?: string | null;
  /** Name of a comparison site that lists this offer on the same product page as the searched product. */
  readonly groupConfirmed?: string | null;
  /** Condition from the store page's structured data (schema.org itemCondition). */
  readonly condition?: Condition;
}

export interface ColorInfo {
  /** Folded color name as written. */
  readonly raw: string;
  readonly family: string | null;
}

export interface BrandInfo {
  /** Canonical folded brand name. */
  readonly name: string;
  readonly display: string;
  /**
   * True for dictionary brands and for a source's brand that the title itself starts with.
   * False for a source's brand field the title does not confirm (often a seller or series name).
   */
  readonly verified: boolean;
  /**
   * structured: the source's brand field, known to the dictionary; title / series: found in the title;
   * title-confirmed: the source's brand field, written at the start of the title; unverified: the
   * source's brand field, not in the title (may be a seller or series name); probable: an unknown
   * first word of the title that is not a common word (most marketplace titles start with the brand).
   */
  readonly source: 'structured' | 'title' | 'series' | 'title-confirmed' | 'unverified' | 'probable';
}

export interface ModelCode {
  readonly scheme: 'apple' | 'samsung' | 'style';
  /** Identifies the product (and for Apple also its color and capacity). */
  readonly base: string;
  /** Variant part, e.g. Samsung color/storage code or a shoe color code. */
  readonly variant: string | null;
  /** Distribution region, e.g. "TU" (Apple Türkiye) or "TUR" (Samsung Türkiye). */
  readonly region: string | null;
  readonly raw: string;
}

export interface Codes {
  /** GTIN padded to 14 digits, checksum verified. */
  readonly gtin: string | null;
  readonly apple: ModelCode | null;
  readonly samsung: ModelCode | null;
  readonly style: ModelCode | null;
  /** IKEA article number without dots. */
  readonly ikea: string | null;
}

export interface Attributes {
  readonly storageGb?: number;
  readonly ramGb?: number;
  readonly screenInch?: number;
  /** Numbers sorted ascending, "28x80x202", so 80x250 and 250x80 compare equal. */
  readonly dimensions?: string;
  readonly capacityKg?: number;
  readonly weightG?: number;
  readonly capacityLt?: number;
  readonly volumeMl?: number;
  readonly powerW?: number;
  readonly caseMm?: number;
  readonly size?: string;
  readonly gender?: string;
  readonly year?: number;
  /** Material families of the product body ("plastic", "steel"), parts such as "cam kapaklı" left out. */
  readonly materials?: readonly string[];
  /** A single length in cm: pan diameter, umbrella width ("28 cm"). */
  readonly lengthCm?: number;
  /** Counted features: { vites: 16, jant: 28, tel: 8, parca: 12, kisilik: 2 }. */
  readonly specs?: Readonly<Record<string, number>>;
  /** A refill pack ("Refill", "Yedek dolum"). */
  readonly refill?: boolean;
}

/** Everything the matcher knows about one listing. */
export interface Identity {
  /** Title after removing sponsored prefixes and marketing tails. */
  readonly title: string;
  /** Folded, unit-normalized title. */
  readonly normTitle: string;
  readonly brand: BrandInfo | null;
  /** What the product is (umbrella, rug, smartphone…), if recognized. */
  readonly productType: ProductType | null;
  /** The type came from a word that also names other things ("organizer", "SSD"): a weak guess. */
  readonly typeWeak: boolean;
  /** Stem of the title's head noun ("temizleyici", "kova"), the kind of product when no type is known. */
  readonly head: string | null;
  /** Group used for matching rules; "accessory" for add-ons such as cases and chargers. */
  readonly category: CategoryId | null;
  readonly isAccessory: boolean;
  /** Sold with something else: "… + Cam Başlığı", "… Kılıf Hediyeli". */
  readonly bundle: boolean;
  readonly codes: Codes;
  /**
   * Every informative word of the title in order, product-type words included; brand, colors, warranty,
   * condition, sizes, units and marketing phrases removed. The full-title comparison uses these.
   */
  readonly contentTokens: readonly string[];
  /** Content words after the model part of the title (feature lists); they weigh less. */
  readonly tailTokens: readonly string[];
  /** Words describing the model after brand, color, variant, type and noise words are removed. */
  readonly modelTokens: readonly string[];
  /**
   * Model words that identify the product (MORUM, 17, Pro, S25), from the model part of the title:
   * before the first comma, dash or bracket, and before the product type when the model comes first.
   * They must all be found in another listing of the same product.
   */
  readonly keyTokens: readonly string[];
  /**
   * Model words that are everyday words, read as the model name only because they follow the brand
   * ("Sound Pocket", "Ingenio Exception"). Sellers may leave them out when a model number is written.
   */
  readonly softKeys: readonly string[];
  /**
   * The model part's words in order (dictionary words included), without the brand, a seller's name before it,
   * long codes, colours, sizes, units and type words. Two listings of one family name the same ones.
   */
  readonly nameTokens: readonly string[];
  /** Size or cut words in the model part ("kısa", "büyük", "midi"). */
  readonly cutWords: readonly string[];
  /** Identifying words after the model part (feature lists, seller codes); they only add similarity. */
  readonly extraKeys: readonly string[];
  /** Descriptive model words (iç, dış, dikdörtgen); they vary between sellers and weigh little. */
  readonly descTokens: readonly string[];
  /** Pro/Max/Ultra… next to a model word, in the model part. */
  readonly discriminators: readonly string[];
  /** Model words containing digits ("17", "s25", "1000xm5"), in the model part. */
  readonly digitTokens: readonly string[];
  /** Long letter+digit codes anywhere in the title ("ls27hg800suxuf", "83jr00aetr", "hd9650/90"). */
  readonly longCodes: readonly string[];
  readonly attributes: Attributes;
  readonly color: ColorInfo | null;
  readonly warranty: Warranty;
  readonly condition: Condition;
  readonly packCount: number;
  readonly sponsored: boolean;
  readonly price: number | null;
  readonly imageHash: string | null;
  readonly imageColor: string | null;
  readonly groupConfirmed: string | null;
  /** Original-case words of the title that identify the model, in order; used to build search queries. */
  readonly queryWords: readonly string[];
  /** Original-case words of the product type as written ("Plaj Şemsiyesi"), for queries. */
  readonly typeWords: readonly string[];
}
