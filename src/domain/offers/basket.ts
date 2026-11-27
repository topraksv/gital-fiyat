/**
 * Basket planning: one offer per item so that the whole basket costs least. Items bought from the same
 * store ship together, so a store's shipping is paid once (the highest shipping among its items; unknown
 * shipping counts as 0). Small baskets are searched exhaustively, larger ones improved item by item.
 */

export interface BasketChoice {
  readonly offerId: string;
  /** Store the item ships from ("Trendyol · MASTERFONE", "Amazon TR"). */
  readonly store: string;
  readonly title: string;
  readonly url: string;
  /** Price of one unit (the owner's price: membership price when the owner has it). */
  readonly price: number;
  /** Null = unknown, 0 = free. */
  readonly shipping: number | null;
}

export interface BasketLine {
  readonly itemId: string;
  readonly title: string;
  readonly quantity: number;
  readonly choices: readonly BasketChoice[];
}

export interface PlannedLine {
  readonly itemId: string;
  readonly title: string;
  readonly quantity: number;
  readonly choice: BasketChoice;
}

export interface StorePlan {
  readonly store: string;
  readonly lines: readonly PlannedLine[];
  readonly subtotal: number;
  readonly shipping: number;
}

export interface BasketPlan {
  readonly stores: readonly StorePlan[];
  readonly total: number;
  readonly shipping: number;
  /** Every item at its own cheapest offer with shipping paid per item: what buying one by one costs. */
  readonly oneByOne: number;
  /** Items without any offer. */
  readonly missing: readonly string[];
}

const EXHAUSTIVE_LIMIT = 20_000;

function cost(lines: readonly BasketLine[], picks: readonly number[]): number {
  const shipping = new Map<string, number>();
  let sum = 0;
  lines.forEach((line, i) => {
    const c = line.choices[picks[i] ?? 0];
    if (!c) return;
    sum += c.price * line.quantity;
    shipping.set(c.store, Math.max(shipping.get(c.store) ?? 0, c.shipping ?? 0));
  });
  for (const s of shipping.values()) sum += s;
  return sum;
}

export function planBasket(input: readonly BasketLine[], maxChoices = 5): BasketPlan {
  const missing = input.filter((l) => l.choices.length === 0).map((l) => l.title);
  const lines = input
    .filter((l) => l.choices.length > 0)
    .map((l) => ({ ...l, choices: [...l.choices].sort((a, b) => a.price + (a.shipping ?? 0) - (b.price + (b.shipping ?? 0))).slice(0, maxChoices) }));

  let best: number[] = lines.map(() => 0);
  let bestCost = cost(lines, best);
  const combinations = lines.reduce((n, l) => n * l.choices.length, 1);

  if (combinations <= EXHAUSTIVE_LIMIT) {
    const picks = lines.map(() => 0);
    for (let n = 0; n < combinations; n++) {
      let rest = n;
      for (let i = 0; i < lines.length; i++) {
        const size = lines[i]?.choices.length ?? 1;
        picks[i] = rest % size;
        rest = Math.floor(rest / size);
      }
      const c = cost(lines, picks);
      if (c < bestCost - 1e-9) {
        bestCost = c;
        best = [...picks];
      }
    }
  } else {
    // Change one item at a time, or move every item a store has to that store, while it helps.
    const stores = [...new Set(lines.flatMap((l) => l.choices.map((c) => c.store)))];
    let improved = true;
    while (improved) {
      improved = false;
      for (const store of stores) {
        const trial = best.map((k, i) => {
          const at = lines[i]?.choices.findIndex((c) => c.store === store) ?? -1;
          return at >= 0 ? at : k;
        });
        const c = cost(lines, trial);
        if (c < bestCost - 1e-9) {
          bestCost = c;
          best = trial;
          improved = true;
        }
      }
      for (let i = 0; i < lines.length; i++) {
        for (let k = 0; k < (lines[i]?.choices.length ?? 0); k++) {
          const trial = [...best];
          trial[i] = k;
          const c = cost(lines, trial);
          if (c < bestCost - 1e-9) {
            bestCost = c;
            best = trial;
            improved = true;
          }
        }
      }
    }
  }

  const byStore = new Map<string, PlannedLine[]>();
  lines.forEach((line, i) => {
    const choice = line.choices[best[i] ?? 0];
    if (!choice) return;
    const list = byStore.get(choice.store) ?? [];
    list.push({ itemId: line.itemId, title: line.title, quantity: line.quantity, choice });
    byStore.set(choice.store, list);
  });
  const stores: StorePlan[] = [...byStore.entries()].map(([store, planned]) => ({
    store,
    lines: planned,
    subtotal: planned.reduce((s, l) => s + l.choice.price * l.quantity, 0),
    shipping: Math.max(0, ...planned.map((l) => l.choice.shipping ?? 0)),
  }));
  const oneByOne = lines.reduce((s, l) => {
    const c = l.choices[0];
    return c ? s + c.price * l.quantity + (c.shipping ?? 0) : s;
  }, 0);
  return { stores, total: bestCost, shipping: stores.reduce((s, x) => s + x.shipping, 0), oneByOne, missing };
}
