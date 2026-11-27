import type { MatchOptions } from '../domain/index.ts';

export interface Memberships {
  readonly trendyolPlus: boolean;
  readonly hepsiburadaPremium: boolean;
  readonly amazonPrime: boolean;
}

export interface Settings {
  readonly disabledSources: readonly string[];
  /** Member prices are shown as extra information; ranking always uses the non-member price. */
  readonly memberships: Memberships;
  /** Search queries sent to each source (1-3). */
  readonly queriesPerSource: number;
  /** Product pages opened to confirm the best offers' live price (0-10). */
  readonly verifyTop: number;
  /** Aggregator product pages opened to list their sellers (0-5). */
  readonly expandAggregates: number;
  /** Credit card programs the owner has ("Bonus", "World"…); never card numbers. */
  readonly cards: readonly string[];
  /** Differences the owner accepts as "the same product" (Ayarlar → Kabul ettiklerim). */
  readonly accept: MatchOptions;
}

/** Card programs offered in settings. */
export const CARD_PROGRAMS: readonly string[] = [
  'Bonus', 'World', 'Maximum', 'Axess', 'CardFinans', 'Paraf', 'Bankkart', 'Advantage', 'Wings', 'Shop&Fly', 'Miles&Smiles', 'Play',
];

/** Program names as offers write them, for the owner's memberships. */
export function membershipPrograms(m: Memberships): string[] {
  return [
    ...(m.trendyolPlus ? ['Trendyol Plus'] : []),
    ...(m.hepsiburadaPremium ? ['Hepsiburada Premium'] : []),
    ...(m.amazonPrime ? ['Amazon Prime'] : []),
  ];
}

export const DEFAULT_SETTINGS: Settings = {
  disabledSources: [],
  memberships: { trendyolPlus: false, hepsiburadaPremium: true, amazonPrime: true },
  queriesPerSource: 2,
  verifyTop: 6,
  expandAggregates: 3,
  cards: [],
  accept: {},
};

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get(KEY))[KEY] as Partial<Settings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    memberships: { ...DEFAULT_SETTINGS.memberships, ...stored?.memberships },
    accept: { ...DEFAULT_SETTINGS.accept, ...stored?.accept },
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [KEY]: settings });
}
