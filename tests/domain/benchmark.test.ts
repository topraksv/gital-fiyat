import { describe, expect, it } from 'vitest';
import { decide, extractIdentity } from '../../src/domain/index.ts';
import pairs from '../fixtures/akakce-pairs.json' with { type: 'json' };

// A fixed sample of the Akakçe benchmark (scripts/bench): store titles on one Akakçe product page are the
// same product; products of the same category are different products. Akakçe keeps colors and sizes on
// separate pages and has some duplicates, so the bars are set at what the labels allow, a little below
// the measured values (2026-11-23: about 81% found, 0.5% false "Birebir aynı" on the full set; the decision
// rules on this sample, 2026-11-29: 80.2% found, 0.8% false "Aynı", 3.2% false "Aynı" or "Benzer").
type Pair = [string, string, number | null, string, number | null, string | null];

const run = (list: readonly Pair[]) =>
  list.map(([, ref, refPrice, cand, candPrice, candBrand]) =>
    decide(extractIdentity({ title: ref, price: refPrice }), extractIdentity({ title: cand, price: candPrice, brand: candBrand })),
  );

describe('Akakçe benchmark sample', () => {
  it('finds most listings of the same product', () => {
    const results = run(pairs.positives as Pair[]);
    const found = results.filter((r) => r.sameProduct).length / results.length;
    expect(found).toBeGreaterThan(0.76);
  });

  it('almost never calls a different product "Birebir aynı"', () => {
    const results = run(pairs.negatives as Pair[]);
    const falseSame = results.filter((r) => r.band === 'same').length / results.length;
    const falseSameOrNear = results.filter((r) => r.sameProduct).length / results.length;
    expect(falseSame).toBeLessThan(0.012);
    expect(falseSameOrNear).toBeLessThan(0.035);
  });
});
