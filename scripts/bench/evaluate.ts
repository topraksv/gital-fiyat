// Scores the matcher on the Akakçe benchmark (see collect-akakce.ts).
//
// For every product whose sellers were read, the first store title is the searched product (as if the
// owner were on that store's page). The other store titles and Akakçe's own title are positives; the
// products of the same category are negatives. Akakçe keeps colours and capacities on separate pages,
// so a negative that the matcher calls "Neredeyse aynı" may be a fair variant; one it calls
// "Birebir aynı" is a real error.
//
//   npm run bench -- bench/akakce-2026-11-23.json [--errors=40] [--save=out.json] [--compare=prev.json]
//   npm run bench -- ~/Downloads/gital-uygun-fiyat-tani/duzeltmeler-….json   (the owner's verdicts, exported from Ayarlar)
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BAND_ORDER, decide, extractIdentity, type Band, type ListingInput } from '../../src/domain/index.ts';
import type { BenchCategory } from './collect-akakce.ts';

interface PairResult {
  readonly key: string;
  readonly category: string;
  readonly positive: boolean;
  readonly ref: string;
  readonly cand: string;
  readonly score: number;
  readonly band: Band;
  readonly same: boolean;
  readonly why: string;
}

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Kullanım: npm run bench -- <benchmark.json> [--errors=40] [--save=out.json] [--compare=prev.json] [--category=slug]');
  process.exit(1);
}
const raw = readFileSync(file);
const data = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as {
  categories?: BenchCategory[];
  positives?: Pair[];
  negatives?: Pair[];
};
const onlyCategory = option('category');
/** Pair files: the benchmark sample (tests/fixtures/akakce-pairs.json.gz) or the owner's exported verdicts. */
type Pair = [string, string, number | null, string, number | null, string | null];

const results: PairResult[] = [];
for (const [list, positive] of [
  [data.positives ?? [], true],
  [data.negatives ?? [], false],
] as const) {
  for (const [category, ref, refPrice, cand, candPrice, candBrand] of list) {
    const m = decide(extractIdentity({ title: ref, price: refPrice }), extractIdentity({ title: cand, price: candPrice, brand: candBrand }));
    results.push({ key: `${category}|${ref}|${cand}|pair`, category, positive, ref, cand, score: m.score, band: m.band, same: m.sameProduct, why: m.reasons.map((r) => r.text).join('; ') });
  }
}
const identityCache = new Map<string, ReturnType<typeof extractIdentity>>();
const identity = (l: ListingInput) => {
  const k = JSON.stringify(l);
  let id = identityCache.get(k);
  if (!id) identityCache.set(k, (id = extractIdentity(l)));
  return id;
};

for (const cat of data.categories ?? []) {
  if (onlyCategory && cat.slug !== onlyCategory) continue;
  const catalog = (p: (typeof cat.products)[number]): ListingInput => ({ title: p.title, brand: p.brand, price: p.price });
  for (const product of cat.products) {
    const [first, ...rest] = product.sellers;
    if (!first) continue;
    const ref = identity({ title: first.title, price: first.price });
    const push = (cand: ListingInput, positive: boolean, tag: string) => {
      const m = decide(ref, identity(cand));
      results.push({
        key: `${cat.slug}|${first.title}|${cand.title}|${tag}`,
        category: cat.slug,
        positive,
        ref: first.title,
        cand: cand.title,
        score: m.score,
        band: m.band,
        same: m.sameProduct,
        why: m.reasons.map((r) => r.text).join('; '),
      });
    };
    const seen = new Set<string>([first.title]);
    for (const s of rest) {
      if (seen.has(s.title)) continue;
      seen.add(s.title);
      push({ title: s.title, price: s.price }, true, 'seller');
    }
    push(catalog(product), true, 'catalog');
    for (const other of cat.products) {
      if (other.code === product.code) continue;
      push(catalog(other), false, 'catalog');
      for (const s of other.sellers.slice(0, 3)) push({ title: s.title, price: s.price }, false, 'seller');
    }
  }
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');
const positives = results.filter((r) => r.positive);
const negatives = results.filter((r) => !r.positive);
const bandCounts = (list: readonly PairResult[]) =>
  BAND_ORDER.map((b) => `${b} ${pct(list.filter((r) => r.band === b).length, list.length)}`).join(' · ');

console.log(`\nÇift: ${results.length} (aynı ürün ${positives.length}, farklı ürün ${negatives.length})`);
console.log(`Aynı ürünü bulma (aynı/neredeyse): ${pct(positives.filter((r) => r.same).length, positives.length)}`);
console.log(`  bant: ${bandCounts(positives)}`);
console.log(`Farklı ürünü "Birebir aynı" sayma: ${pct(negatives.filter((r) => r.band === 'same').length, negatives.length)} (${negatives.filter((r) => r.band === 'same').length})`);
console.log(`Farklı ürünü aynı ürün sayma (aynı+neredeyse): ${pct(negatives.filter((r) => r.same).length, negatives.length)} (${negatives.filter((r) => r.same).length})`);
console.log(`  bant: ${bandCounts(negatives)}`);

console.log('\nKategori        bulma   yanlış-aynı  yanlış-neredeyse');
for (const slug of [...new Set(results.map((r) => r.category))]) {
  const pos = positives.filter((r) => r.category === slug);
  const neg = negatives.filter((r) => r.category === slug);
  console.log(
    `${slug.padEnd(22)} ${pct(pos.filter((r) => r.same).length, pos.length).padStart(6)}  ${String(neg.filter((r) => r.band === 'same').length).padStart(6)}  ${String(neg.filter((r) => r.same && r.band !== 'same').length).padStart(8)}`,
  );
}

const errors = Number(option('errors') ?? 25);
const show = (title: string, list: readonly PairResult[]) => {
  if (!list.length || errors === 0) return;
  console.log(`\n${title} (${list.length})`);
  for (const r of list.slice(0, errors)) {
    console.log(`  %${String(r.score).padStart(3)} ${r.band.padEnd(7)} [${r.category}]\n     A: ${r.ref.slice(0, 110)}\n     B: ${r.cand.slice(0, 110)}\n     ${r.why.slice(0, 220)}`);
  }
};
show('YANLIŞ "BİREBİR AYNI"', negatives.filter((r) => r.band === 'same').sort((a, b) => b.score - a.score));
show('KAÇAN AYNI ÜRÜN', positives.filter((r) => !r.same).sort((a, b) => b.score - a.score));
if (args.includes('--near')) show('FARKLI ÜRÜN "NEREDEYSE AYNI"', negatives.filter((r) => r.same && r.band !== 'same').sort((a, b) => b.score - a.score));

const save = option('save');
if (save) writeFileSync(save, JSON.stringify(results));
const compare = option('compare');
if (compare) {
  const prev = new Map((JSON.parse(readFileSync(compare, 'utf8')) as PairResult[]).map((r) => [r.key, r]));
  const better: PairResult[] = [];
  const worse: PairResult[] = [];
  for (const r of results) {
    const p = prev.get(r.key);
    if (!p || p.same === r.same) continue;
    (r.same === r.positive ? better : worse).push(r);
  }
  console.log(`\nÖnceki sürüme göre: ${better.length} düzeldi, ${worse.length} bozuldu`);
  for (const r of worse.slice(0, errors)) console.log(`  BOZULDU ${r.positive ? '+' : '-'} %${r.score} ${r.band}\n     A: ${r.ref.slice(0, 100)}\n     B: ${r.cand.slice(0, 100)}\n     ${r.why.slice(0, 200)}`);
  // "Aynı" and "Benzer" are both a same product, so a changed axis moves a band without changing `same`.
  const moved = results.filter((r) => prev.has(r.key) && prev.get(r.key)!.same === r.same && prev.get(r.key)!.band !== r.band);
  console.log(`Kararı aynı kalıp grubu değişen: ${moved.length}`);
  for (const r of moved.slice(0, errors)) console.log(`  ${prev.get(r.key)!.band} → ${r.band} ${r.positive ? '+' : '-'}\n     A: ${r.ref.slice(0, 100)}\n     B: ${r.cand.slice(0, 100)}`);
}
