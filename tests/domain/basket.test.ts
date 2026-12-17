import { describe, expect, it } from 'vitest';
import { planBasket, type BasketChoice } from '../../src/domain/index.ts';

const c = (store: string, price: number, shipping: number | null): BasketChoice => ({
  offerId: `${store}-${price}`,
  store,
  title: store,
  url: `https://example.test/${store}`,
  price,
  shipping,
});

describe('basket plan', () => {
  it('ships items from one store together when that beats the cheapest item prices', () => {
    const plan = planBasket([
      { itemId: 'a', title: 'A', quantity: 1, choices: [c('X', 100, 40), c('Y', 110, 40)] },
      { itemId: 'b', title: 'B', quantity: 1, choices: [c('Z', 200, 40), c('Y', 205, 40)] },
    ]);
    // One by one: 100+40 + 200+40 = 380. Both from Y: 110+205+40 = 355.
    expect(plan.oneByOne).toBe(380);
    expect(plan.total).toBe(355);
    expect(plan.stores.map((s) => s.store)).toEqual(['Y']);
  });

  it('counts quantity, takes unknown shipping as none and reports items without offers', () => {
    const plan = planBasket([
      { itemId: 'a', title: 'A', quantity: 3, choices: [c('Y', 10, 5), c('X', 10, null), c('V', 11, null)] },
      { itemId: 'b', title: 'B', quantity: 1, choices: [] },
    ]);
    expect(plan).toMatchObject({ total: 30, oneByOne: 30, shipping: 0, missing: ['B'] });
    expect(plan.stores.map((s) => s.store)).toEqual(['X']);
    // Three at 95 with 6 shipping beat three at 100: one by one is the cheaper choice too, not a saving.
    const three = planBasket([{ itemId: 'a', title: 'A', quantity: 3, choices: [c('A', 100, 0), c('B', 95, 6)] }]);
    expect(three).toMatchObject({ total: 291, oneByOne: 291 });
  });

  it('improves large baskets item by item', () => {
    const lines = Array.from({ length: 9 }, (_, i) => ({
      itemId: String(i),
      title: String(i),
      quantity: 1,
      choices: [c('X', 50, 30), c('Y', 52, 30), c('Z', 49, 30), c('W', 55, 0), c('V', 60, 0)],
    }));
    const plan = planBasket(lines);
    // Everything from one store with free or single shipping beats spreading over stores.
    expect(plan.stores).toHaveLength(1);
    expect(plan.total).toBeLessThanOrEqual(9 * 49 + 30);

    // Moving one item to a store others already ship from pays, where moving every item that store has does not.
    const line = (i: number, choices: BasketChoice[]) => ({ itemId: String(i), title: String(i), quantity: 1, choices: [...choices, ...[1, 2, 3, 4].map((n) => c('Z', 500 + n + i * 10, 30)).slice(0, 5 - choices.length)] });
    const spread = planBasket([
      line(0, [c('A', 100, 30), c('X', 105, 30)]),
      line(1, [c('X', 100, 30)]),
      line(2, [c('X', 100, 30)]),
      line(3, [c('B', 100, 30), c('X', 200, 30)]),
      ...[4, 5, 6].map((i) => line(i, [c('C', 100, 30)])),
    ]);
    expect(spread.total).toBe(795);
    expect(spread.stores.map((s) => [s.store, s.lines.length])).toEqual([['X', 3], ['B', 1], ['C', 3]]);
  });
});
