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

  it('counts quantity and reports items without offers', () => {
    const plan = planBasket([
      { itemId: 'a', title: 'A', quantity: 3, choices: [c('X', 10, 0)] },
      { itemId: 'b', title: 'B', quantity: 1, choices: [] },
    ]);
    expect(plan.total).toBe(30);
    expect(plan.missing).toEqual(['B']);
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
  });
});
