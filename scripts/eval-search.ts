// Runs the extension's search pipeline from the command line on a title or a product URL, for tuning
// the matcher on live results. Only sources that answer plain requests are used (no bot-protection
// workarounds); image fingerprints and background tabs need a browser and are skipped.
//
//   npm run eval -- "IKEA MORUM yolluk 80x250"
//   npm run eval -- https://www.ikea.com.tr/urun/morum-bej-80x250-cm-yolluk-00624164
import { DOMParser } from 'linkedom';
import { BAND_LABEL, BAND_ORDER, type ListingInput } from '../src/domain/index.ts';
import { readProductFromDocument } from '../src/sources/product-reader.ts';
import { DEFAULT_SETTINGS } from '../src/data/settings.ts';
import { runSearch, type SearchSnapshot } from '../src/services/search.ts';
import { SOURCES } from '../src/sources/registry.ts';

const OPEN_SOURCES = ['akakce', 'amazon', 'mediamarkt', 'vatan'];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

const g = globalThis as unknown as Record<string, unknown>;
g['DOMParser'] = DOMParser;
g['chrome'] = { runtime: { sendMessage: async () => ({ ok: false, error: 'eval: tarayıcı sekmesi yok' }) } };
const nativeFetch = globalThis.fetch;
g['fetch'] = (url: string, init?: RequestInit) =>
  nativeFetch(url, { ...init, headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9', ...(init?.headers ?? {}) } });

const jsonArg = process.argv.find((a) => a.startsWith('--json='));
const input = process.argv.slice(2).filter((a) => !a.startsWith('--json=')).join(' ').trim();
if (!input) {
  console.error('Kullanım: npm run eval -- "<ürün adı ya da linki>"');
  process.exit(1);
}

let listing: ListingInput = { title: input };
let imageUrl: string | null = null;
if (/^https?:\/\//.test(input)) {
  const res = await nativeFetch(input, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR' } });
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html') as unknown as Document;
  const product = readProductFromDocument(doc, res.url);
  if (!product) {
    console.error(`Ürün okunamadı (HTTP ${res.status}).`);
    process.exit(1);
  }
  listing = product.listing;
  imageUrl = product.image;
}

let last: SearchSnapshot | null = null;
await runSearch(
  { listing, imageUrl },
  { ...DEFAULT_SETTINGS, disabledSources: SOURCES.map((s) => s.id).filter((id) => !OPEN_SOURCES.includes(id)), verifyTop: 4 },
  (s) => {
    last = s;
  },
  new AbortController().signal,
);

const snap = last as unknown as SearchSnapshot;
if (jsonArg) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(jsonArg.slice('--json='.length), JSON.stringify(snap));
}
const r = snap.reference;
console.log(`\nARANAN: ${r.title}`);
console.log(
  `  marka: ${r.brand?.display ?? '-'} (${r.brand?.source ?? '-'}) | tür: ${r.productType?.label ?? '-'} | anahtar: ${r.keyTokens.join(' ') || '-'} | tarif: ${r.descTokens.join(' ') || '-'}`,
);
console.log(`  kategori: ${listing.category ?? '-'} | renk: ${r.color?.raw ?? '-'} | ölçü/kapasite: ${JSON.stringify(r.attributes)}`);
console.log(`  sorgular: ${snap.queries.map((q) => q.text).join(' · ')}`);
console.log(`  kaynaklar: ${snap.sources.filter((s) => s.state !== 'disabled').map((s) => `${s.id}=${s.state}:${s.count}`).join('  ')}`);
for (const band of BAND_ORDER) {
  const list = snap.results.filter((s) => s.match.band === band);
  if (!list.length) continue;
  console.log(`\n== ${BAND_LABEL[band]} (${list.length})`);
  for (const s of list.slice(0, band === 'same' || band === 'near' ? 12 : 8)) {
    const why = s.match.reasons.map((x) => x.text + (x.delta ? ` ${x.delta}` : '')).join('; ');
    console.log(
      `  %${String(s.match.score).padStart(3)} ${String(s.netPrice ?? '-').padStart(8)} ${(s.offer.seller ?? s.offer.sourceName).slice(0, 22).padEnd(22)} ${s.offer.title.slice(0, 70)}\n        ${why.slice(0, 180)}`,
    );
  }
}
