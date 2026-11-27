// Scores saved candidate pools (live-batch.ts) with the current matcher and prints, per search, how many
// candidates fall in each group and samples of each, to judge whether every group makes sense.
//
//   npm run bench:review -- bench/live-2026-11-23 [--only=slug] [--show=6] [--save=a.json] [--compare=a.json]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAND_ORDER, extractIdentity, rankOffers, scoreOffers, type Offer } from '../../src/domain/index.ts';

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dir = args.find((a) => !a.startsWith('--')) ?? 'bench/live';
const show = Number(option('show') ?? 5);
const only = option('only');
const summary: Record<string, Record<string, string[]>> = {};
const prev = option('compare') ? (JSON.parse(readFileSync(option('compare') as string, 'utf8')) as typeof summary) : null;

const totals = Object.fromEntries(BAND_ORDER.map((b) => [b, 0])) as Record<string, number>;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  if (only && !file.includes(only)) continue;
  const pool = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { query: string; offers: Offer[] };
  const ref = extractIdentity({ title: pool.query });
  const ranked = rankOffers(scoreOffers(ref, pool.offers));
  const by = Object.fromEntries(BAND_ORDER.map((b) => [b, ranked.filter((r) => r.match.band === b)]));
  summary[file] = Object.fromEntries(BAND_ORDER.map((b) => [b, by[b]!.map((r) => r.offer.id)]));
  for (const b of BAND_ORDER) totals[b]! += by[b]!.length;
  console.log(`\n### ${pool.query}  [tür: ${ref.productType?.label ?? '-'}; marka: ${ref.brand?.display ?? '-'}]`);
  console.log(`   ${BAND_ORDER.map((b) => `${b} ${by[b]!.length}`).join(' · ')}  (toplam ${ranked.length})`);
  for (const b of BAND_ORDER) {
    const list = by[b]!;
    if (!list.length || (b === 'unrelated' && !args.includes('--unrelated'))) continue;
    for (const r of list.slice(0, show)) {
      const moved = prev?.[file] && !prev[file]![b]?.includes(r.offer.id) ? ' *' : '';
      console.log(`   ${b.padEnd(9)} %${String(r.match.score).padStart(3)} ${String(r.netPrice ?? '-').padStart(8)}  ${r.offer.title.slice(0, 78)}${moved}`);
      if (args.includes('--why')) console.log(`              ${r.match.reasons.map((x) => x.text).join('; ').slice(0, 150)}`);
    }
  }
}
console.log(`\nTOPLAM: ${BAND_ORDER.map((b) => `${b} ${totals[b]}`).join(' · ')}`);
const save = option('save');
if (save) writeFileSync(save, JSON.stringify(summary));
