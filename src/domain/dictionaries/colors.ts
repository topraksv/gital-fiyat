/**
 * Color names (folded) grouped into families. A marketing name is added to a family only with evidence.
 * Evidence notes:
 * - "abis": Akakçe lists "iPhone 17 Pro Max 256 GB Abis" with color variant "Mavi" (2026-11-23).
 * - "kozmik turuncu": Akakçe color variant "Turuncu".
 * - "burgonya", "buzul": Apple Türkiye's names for Burgundy and Glacier, sold as those colours (edge run 2026-11-29).
 * Ambiguous words ("kahve" = coffee, "dogal" = natural titanium, "glacier" = The North Face's fleece line) are
 * intentionally left out.
 */
export interface ColorFamily {
  readonly family: string;
  readonly names: readonly string[];
}

export const COLOR_FAMILIES: readonly ColorFamily[] = [
  { family: 'black', names: ['siyah', 'black', 'gece yarisi', 'gece siyahi', 'obsidyen', 'uzay siyahi', 'mat siyah', 'jet black', 'titanyum siyah'] },
  { family: 'white', names: ['beyaz', 'white', 'pamuk beyazi', 'kirik beyaz', 'inci beyazi', 'titanyum beyaz'] },
  { family: 'gray', names: ['gri', 'gray', 'grey', 'uzay grisi', 'space gray', 'grafit', 'graphite', 'antrasit', 'fume', 'koyu gri', 'acik gri', 'titanyum gri'] },
  { family: 'silver', names: ['gumus', 'silver', 'gumus rengi', 'krom', 'chrome'] },
  { family: 'copper', names: ['bakir', 'copper', 'bakir rengi'] },
  { family: 'gold', names: ['altin', 'gold', 'dore', 'altin rengi', 'ucuk altin', 'ucuk altin rengi', 'sampanya'] },
  { family: 'blue', names: ['mavi', 'blue', 'derin mavi', 'abis', 'buz mavisi', 'acik mavi', 'koyu mavi', 'gok mavisi', 'sis mavisi', 'okyanus mavisi', 'pasifik mavisi', 'sierra mavisi', 'indigo'] },
  { family: 'navy', names: ['lacivert', 'navy', 'gece mavisi'] },
  { family: 'turquoise', names: ['turkuaz', 'turquoise'] },
  { family: 'green', names: ['yesil', 'green', 'koyu yesil', 'acik yesil', 'zeytin yesili', 'alpin yesili', 'nane yesili', 'mint'] },
  { family: 'khaki', names: ['haki', 'khaki'] },
  { family: 'red', names: ['kirmizi', 'red', 'product red'] },
  { family: 'burgundy', names: ['bordo', 'burgundy', 'burgonya'] },
  { family: 'glacier', names: ['buzul'] },
  { family: 'orange', names: ['turuncu', 'orange', 'kozmik turuncu'] },
  { family: 'yellow', names: ['sari', 'yellow', 'hardal'] },
  { family: 'pink', names: ['pembe', 'pink', 'pudra', 'gul kurusu', 'fusya'] },
  { family: 'purple', names: ['mor', 'purple', 'lila', 'lavanta', 'eflatun'] },
  { family: 'brown', names: ['kahverengi', 'brown', 'taba', 'camel', 'cikolata'] },
  { family: 'beige', names: ['bej', 'beige', 'krem', 'ekru', 'vizon', 'tas rengi'] },
  { family: 'multi', names: ['cok renkli', 'renkli'] },
];

export const COLOR_NAME_TO_FAMILY: ReadonlyMap<string, string> = new Map(
  COLOR_FAMILIES.flatMap((f) => f.names.map((n) => [n, f.family] as const)),
);

export const ALL_COLOR_NAMES: readonly string[] = [...COLOR_NAME_TO_FAMILY.keys()];
