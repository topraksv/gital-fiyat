export { cleanTitle, extractIdentity, stripSiteSuffix } from './identity/extract.ts';
export type {
  Condition,
  Identity,
  ListingInput,
  Warranty,
} from './identity/types.ts';

export { decide } from './matching/decide.ts';
export type { MatchOptions, Reason } from './matching/compare.ts';
export { BAND_LABEL, BAND_ORDER } from './matching/bands.ts';
export type { Band } from './matching/bands.ts';

export { fingerprintFromRgba } from './image/fingerprint.ts';
export type { ImageFingerprint } from './image/fingerprint.ts';

export { generateQueries } from './query/generate.ts';

export { dedupeOffers, feedbackKey, quotable, rankOffers, scoreOffers } from './offers/score.ts';
export type { Feedback, ScoreOptions } from './offers/score.ts';
export type { Offer, ScoredOffer } from './offers/types.ts';

export { decimal, findTrPrices, parseTrPrice } from './price/parse.ts';
export { fold } from './text/normalize.ts';

export { planBasket } from './offers/basket.ts';
export { modelRows, namesAProduct, type ModelRow } from './offers/models.ts';
export type { BasketChoice, BasketLine } from './offers/basket.ts';

export { MATERIAL_LABEL } from './dictionaries/materials.ts';

export {
  AKAKCE, AMAZON, DEFACTO, DR, FLO, GRATIS, GURGENCLER, HEPSIBURADA, hostOf, IKEA, ITOPYA, KARACA, KITAPYURDU, KOCTAS, KOTON, LCW,
  MEDIAMARKT, N11, PTTAVM, SOURCE_INFO, TEKNOSA, TRENDYOL, VATAN, VIVENSE,
} from './sources.ts';
export type { SourceInfo } from './sources.ts';
export { runSearch, withoutTracking } from './search.ts';
export type {
  PageRead,
  ParseResult,
  ProductPage,
  SearchPhase,
  SearchPorts,
  SearchRequest,
  SearchSnapshot,
  SourceStatus,
} from './search.ts';
