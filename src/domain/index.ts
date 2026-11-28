export { cleanTitle, extractIdentity, stripGifts, stripSiteSuffix } from './identity/extract.ts';
export { extractCodes, normalizeGtin } from './identity/codes.ts';
export type {
  Attributes,
  BrandInfo,
  CategoryId,
  Codes,
  ColorInfo,
  Condition,
  Identity,
  ListingInput,
  ModelCode,
  ProductType,
  Warranty,
} from './identity/types.ts';

export { compareIdentities } from './matching/compare.ts';
export type { MatchOptions, MatchResult, Reason, Relation } from './matching/compare.ts';
export { BAND_LABEL, BAND_MIN, BAND_ORDER, bandFor } from './matching/bands.ts';
export type { Band } from './matching/bands.ts';
export { OFFER_PENALTY, PROFILES, profileFor } from './matching/profiles.ts';

export { fingerprintFromRgba, hashSimilarity } from './image/fingerprint.ts';
export type { ImageFingerprint } from './image/fingerprint.ts';

export { generateQueries } from './query/generate.ts';
export type { SearchQuery } from './query/generate.ts';

export { dedupeOffers, feedbackKey, netPrice, offerCost, rankOffers, scoreOffers } from './offers/score.ts';
export type { Feedback, PriceOptions, ScoreOptions } from './offers/score.ts';
export type { Cost, Offer, ScoredOffer, SourceKind } from './offers/types.ts';

export { findTrPrices, parseTrPrice } from './price/parse.ts';
export { fold, normalizeText, tokenize, trLower } from './text/normalize.ts';
export { keySimilarity } from './text/similarity.ts';
export type { KeyMatch } from './text/similarity.ts';

export { planBasket } from './offers/basket.ts';
export type { BasketChoice, BasketLine, BasketPlan, PlannedLine, StorePlan } from './offers/basket.ts';

export { MATERIAL_LABEL } from './dictionaries/materials.ts';

export { AKAKCE, AMAZON, CIMRI, HEPSIBURADA, hostOf, IKEA, MEDIAMARKT, N11, PTTAVM, SOURCE_INFO, TEKNOSA, TRENDYOL, VATAN } from './sources.ts';
export type { SourceInfo } from './sources.ts';
export { runSearch } from './search.ts';
export type {
  AggregatePage,
  Cancellation,
  PageRead,
  ParseResult,
  ProductPage,
  SearchPhase,
  SearchPorts,
  SearchRequest,
  SearchSettings,
  SearchSnapshot,
  SourceState,
  SourceStatus,
} from './search.ts';
