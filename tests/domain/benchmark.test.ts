import { describe, expect, it } from 'vitest';
import { decide, extractIdentity } from '../../src/domain/index.ts';
import { gunzipped } from '../fixtures/page.ts';

// A fixed sample of the Akakçe benchmark (scripts/bench): store titles on one Akakçe product page are the
// same product; products of the same category are different products. Akakçe keeps colors and sizes on
// separate pages and has some duplicates, so the bars sit a little below the measured values (docs/HEALTH.md).
type Pair = [string, string, number | null, string, number | null, string | null];
const pairs = JSON.parse(gunzipped('./akakce-pairs.json.gz')) as { positives: Pair[]; negatives: Pair[] };

const run = (list: readonly Pair[]) =>
  list.map(([, ref, refPrice, cand, candPrice, candBrand]) =>
    decide(extractIdentity({ title: ref, price: refPrice }), extractIdentity({ title: cand, price: candPrice, brand: candBrand })),
  );

describe('Akakçe benchmark sample', () => {
  it('finds most listings of the same product', () => {
    const results = run(pairs.positives);
    const found = results.filter((r) => r.sameProduct).length / results.length;
    expect(found).toBeGreaterThan(0.76);
  });

  it('almost never calls a different product "Birebir aynı"', () => {
    const results = run(pairs.negatives);
    const falseSame = results.filter((r) => r.band === 'same').length / results.length;
    const falseSameOrNear = results.filter((r) => r.sameProduct).length / results.length;
    expect(falseSame).toBeLessThan(0.012);
    expect(falseSameOrNear).toBeLessThan(0.035);
  });
});
