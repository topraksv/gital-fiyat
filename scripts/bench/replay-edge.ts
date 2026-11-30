// Replays a test-mode run (Ayarlar → Tanılama → Test modunu aç) on this machine: the engine's whole search runs
// again for every item, and each page it asks for is served from what the owner's browser recorded. Readers and
// matching can then be changed and measured without a new run; a page the run never fetched (a new query, a new
// store) is reported as missing, as that needs the next browser run.
//
//   node scripts/bench/replay-edge.ts unpack <run folder from İndirilenler> <out>   (once: pages stored by hash)
//   node scripts/bench/replay-edge.ts run <unpacked> <snapshots out> [t001 t002 …]
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DOMParser } from 'linkedom';
import { DEFAULT_SETTINGS } from '../../src/data/settings.ts';
import { runSearch, type PageRead, type SearchPorts, type SearchRequest, type SearchSnapshot } from '../../src/domain/index.ts';
import { readProductFromDocument } from '../../src/sources/product-reader.ts';
import { SOURCES, sourceById } from '../../src/sources/registry.ts';

interface Recorded {
  readonly url: string;
  readonly sourceId: string;
  readonly purpose: string;
  readonly status: number;
  readonly blocked: boolean;
  readonly error: string | null;
  html: string | null;
}
interface ItemFile {
  readonly item: { readonly id: string };
  readonly request: SearchRequest | null;
  readonly requests: Recorded[];
}

const [mode, from, to, ...only] = process.argv.slice(2);
if (!mode || !from || !to) {
  console.error('Kullanım: replay-edge.ts unpack <koşu klasörü> <çıktı> | run <açılmış klasör> <çıktı> [id…]');
  process.exit(1);
}

if (mode === 'unpack') {
  mkdirSync(join(to, 'pages'), { recursive: true });
  mkdirSync(join(to, 'items'), { recursive: true });
  // Edge saves the gzip blobs as .txt; both names are accepted.
  for (const name of readdirSync(from).filter((f) => /^t\d+\.(?:json\.gz|txt)$/.test(f)).sort()) {
    const file = JSON.parse(gunzipSync(readFileSync(join(from, name))).toString()) as ItemFile;
    for (const r of file.requests) {
      if (!r.html) continue;
      const hash = createHash('sha1').update(r.html).digest('hex');
      const page = join(to, 'pages', `${hash}.html.gz`);
      // Named by its hash, so writing it again writes the same bytes; a check first would only open a race.
      writeFileSync(page, gzipSync(r.html));
      r.html = hash;
    }
    writeFileSync(join(to, 'items', `${file.item.id}.json`), JSON.stringify(file));
  }
  process.exit(0);
}

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html') as unknown as Document;
const missing = (url: string) => ({ ok: false as const, blocked: false, error: `kayıtta yok: ${url}` });

mkdirSync(to, { recursive: true });
const ids = only.length ? only : readdirSync(join(from, 'items')).map((f) => f.replace('.json', '')).sort();
for (const id of ids) {
  const file = JSON.parse(readFileSync(join(from, 'items', `${id}.json`), 'utf8')) as ItemFile;
  if (!file.request) continue;
  const pages = new Map<string, Recorded>();
  // The last fetch of a URL wins: a blocked fetch retried in a tab is recorded twice.
  for (const r of file.requests) pages.set(`${r.purpose} ${r.url}`, r);
  const notRecorded: string[] = [];
  const page = async <T>(purpose: string, url: string, read: (doc: Document, url: string) => T): Promise<PageRead<T>> => {
    const r = pages.get(`${purpose} ${url}`);
    if (!r) {
      notRecorded.push(`${purpose} ${url}`);
      return missing(url);
    }
    if (r.blocked || r.error || !r.html || r.status >= 400) return { ok: false, blocked: r.blocked, error: r.error ?? `HTTP ${r.status}` };
    const html = gunzipSync(readFileSync(join(from, 'pages', `${r.html}.html.gz`))).toString();
    return { ok: true, value: read(parse(html), url), finalUrl: url, via: 'replay' };
  };
  const ports: SearchPorts = {
    sources: SOURCES,
    readSearch: (info, url) => page('search', url, (doc, u) => sourceById(info.id)!.parseSearch(doc, u)),
    readSellers: (info, url) => {
      const read = sourceById(info.id)?.parseProductPage;
      return read ? page('product', url, read) : Promise.resolve({ ok: false, blocked: false, error: 'no seller reader' });
    },
    readProductPage: (_id, url) => page('verify', url, readProductFromDocument),
    // Images were not recorded.
    fingerprint: () => Promise.resolve(null),
    // Updates while the search runs are not needed: the last one is emitted directly.
    later: () => () => {},
  };
  let last: SearchSnapshot | null = null;
  await runSearch(file.request, DEFAULT_SETTINGS, ports, (s) => (last = s), { aborted: false });
  const snapshot = last as SearchSnapshot | null;
  writeFileSync(
    join(to, `${id}.json`),
    JSON.stringify({
      id,
      notRecorded,
      queries: snapshot?.queries ?? [],
      results: (snapshot?.results ?? []).map((r) => ({
        title: r.offer.title,
        url: r.offer.url,
        sourceId: r.offer.sourceId,
        seller: r.offer.seller,
        price: r.offer.price,
        score: r.match.score,
        group: r.match.band,
        reasons: r.match.reasons.map((x) => x.text),
        listing: r.offer.listing,
      })),
      reference: file.request.listing,
    }),
  );
  console.log(`${id}  ${snapshot?.results.length ?? 0} sonuç  ${notRecorded.length} sayfa kayıtta yok`);
}
