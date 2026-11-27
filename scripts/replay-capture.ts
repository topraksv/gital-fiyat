// Replays a diagnostics capture saved from the owner's browser (Ayarlar → Tanılama). Every saved page
// goes through its source's reader again, and all offers are scored against the searched product, so
// readers and matching can be tuned on real pages of sites that block command-line requests.
//
//   npm run replay -- ~/Downloads/gital-uygun-fiyat-tani/2026-11-23-13-52-47
//   npm run replay -- <dir> --title="Başka bir ürün adı"   (score the same pool against another title)
//   npm run replay -- <dir> --pages                        (what each reader read from each page)
//   npm run replay -- <dir> --json=snapshot.json           (a panel snapshot, for UI previews)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { writeFileSync } from 'node:fs';
import { BAND_LABEL, BAND_ORDER, dedupeOffers, extractIdentity, generateQueries, rankOffers, scoreOffers, type Offer } from '../src/domain/index.ts';
import { readProductFromDocument } from '../src/sources/product-reader.ts';
import { sourceById } from '../src/sources/registry.ts';
import { makeOffer } from '../src/sources/parse-utils.ts';

interface CapturedRequest {
  readonly sourceId: string;
  readonly purpose: string;
  readonly url: string;
}

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
if (!dir) {
  console.error('Kullanım: npm run replay -- <tanılama klasörü> [--title="..."] [--pages] [--search=<kelime>]');
  process.exit(1);
}

const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) as {
  lastQuery: string;
  requests: CapturedRequest[];
};
const only = option('search');
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html') as unknown as Document;

let offers: Offer[] = [];
summary.requests.forEach((r, i) => {
  if (only && !decodeURIComponent(r.url).toLowerCase().includes(only.toLowerCase())) return;
  const file = join(dir, `${String(i + 1).padStart(2, '0')}-${r.sourceId}-${r.purpose}.html`);
  let html: string;
  try {
    html = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const source = sourceById(r.sourceId);
  let found: Offer[] = [];
  let method = 'none';
  if (r.purpose === 'search' && source) {
    const res = source.parseSearch(parse(html), r.url);
    found = res.offers;
    method = res.method;
  } else if (r.purpose === 'product' && source?.parseProductPage) {
    const res = source.parseProductPage(parse(html), r.url);
    found = res.offers;
    method = res.method;
  } else if (r.purpose === 'verify') {
    const page = readProductFromDocument(parse(html), r.url);
    if (page && source) {
      found = [makeOffer(source, { title: page.listing.title, url: r.url, price: page.price, imageUrl: page.image, listing: page.listing }, `verify:${r.url}`)];
      method = 'product-page';
    }
  }
  if (args.includes('--pages')) {
    console.log(`\n#${i + 1} ${r.sourceId} ${r.purpose} → ${found.length} (${method})  ${decodeURIComponent(r.url).slice(0, 120)}`);
    for (const o of found.slice(0, 6)) {
      console.log(`    ${String(o.price ?? '-').padStart(8)}  ${o.listing.brand ? `[${o.listing.brand}] ` : ''}${o.title.slice(0, 90)}`);
    }
  }
  offers = dedupeOffers([...offers, ...found]);
});

const title = option('title') ?? summary.lastQuery;
const reference = extractIdentity({ title, brand: option('brand') ?? null });
const ranked = rankOffers(scoreOffers(reference, offers));
const json = option('json');
if (json) {
  const sources = [...new Set(summary.requests.map((r) => r.sourceId))].map((id) => ({
    id,
    name: id,
    state: 'ok',
    count: ranked.filter((s) => s.offer.sourceId === id).length,
    detail: '',
    experimental: false,
  }));
  writeFileSync(
    json,
    JSON.stringify({ request: { listing: { title } }, reference, queries: generateQueries(reference), results: ranked, sources, aggregatePages: [], phase: 'done', startedAt: Date.now() }),
  );
}
console.log(`\nARANAN: ${reference.title}`);
console.log(
  `  marka: ${reference.brand?.display ?? '-'} | tür: ${reference.productType?.label ?? '-'} | anahtar: ${reference.keyTokens.join(' ') || '-'} | tarif: ${reference.descTokens.join(' ') || '-'}`,
);
console.log(`  aday: ${ranked.length}`);
const limit = Number(option('limit') ?? 15);
for (const band of BAND_ORDER) {
  const list = ranked.filter((s) => s.match.band === band);
  if (!list.length) continue;
  console.log(`\n== ${BAND_LABEL[band]} (${list.length})`);
  for (const s of list.slice(0, band === 'unrelated' ? 5 : limit)) {
    const why = s.match.reasons.map((x) => x.text + (x.delta ? ` ${x.delta}` : '')).join('; ');
    console.log(
      `  %${String(s.match.score).padStart(3)} ${String(s.netPrice ?? '-').padStart(8)} ${s.offer.sourceName.slice(0, 11).padEnd(11)} ${s.offer.title.slice(0, 80)}\n        ${why.slice(0, 200)}`,
    );
  }
}
