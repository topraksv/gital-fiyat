// Runs live searches with the open sources (Akakçe, Amazon, MediaMarkt, Vatan) for many products and
// saves each candidate pool. review.ts scores the saved pools again with the current matcher, so changes
// are compared on the same candidates without new requests.
//
//   npm run bench:live -- --out=bench/live-2026-11-23 [--list=queries.txt]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { DEFAULT_SETTINGS } from '../../src/data/settings.ts';
import { runSearch } from '../../src/services/search.ts';
import type { SearchSnapshot } from '../../src/domain/index.ts';
import { SOURCES } from '../../src/sources/registry.ts';

export const DEFAULT_QUERIES = [
  'Karcher SC 2 EasyFix Buharlı Temizleyici',
  'Philips 3000 Serisi Hava Temizleyici AC0830/10',
  "De'Longhi Magnifica S ECAM22.110.B Tam Otomatik Kahve Makinesi",
  'Dyson V15 Detect Absolute Kablosuz Süpürge',
  'Logitech MX Master 3S Kablosuz Mouse Grafit',
  'Nike Air Max 90 Erkek Spor Ayakkabı Beyaz',
  "Levi's 501 Original Erkek Jean Pantolon",
  'Tefal Ingenio Easy Plus 13 Parça Tava Tencere Seti',
  'LEGO Technic Ferrari Daytona SP3 42143',
  'Arzum Okka Minio Türk Kahvesi Makinesi',
  'Bosch Serie 4 SMS4HVI33E Bulaşık Makinesi',
  'Xiaomi Robot Vacuum S20 Robot Süpürge',
  'Samsung Galaxy Watch7 44mm Akıllı Saat',
  'Pampers Premium Care 4 Numara Bebek Bezi 104 Adet',
  'Nivea Soft Nemlendirici Krem 300 ml',
  'Fakir Hurricane Toz Torbasız Süpürge',
  'IKEA KALLAX Raf Ünitesi 77x147 Beyaz',
  "Paşabahçe Timeless 6'lı Su Bardağı",
  'JBL Tune 520BT Kulak Üstü Bluetooth Kulaklık Siyah',
  'Karaca Hatır Plus Türk Kahve Makinesi',
  'Korkmaz Hızır Düdüklü Tencere 7 Litre',
  'Columbia Powder Lite Erkek Mont Siyah',
  'Bambu Kesme Tahtası 3lü Set',
  'Philips OneBlade QP2724/20 Tıraş Makinesi',
];

const OPEN_SOURCES = ['akakce', 'amazon', 'mediamarkt', 'vatan'];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const g = globalThis as unknown as Record<string, unknown>;
g['DOMParser'] = DOMParser;
g['chrome'] = { runtime: { sendMessage: async () => ({ ok: false, error: 'yok' }) } };
const nativeFetch = globalThis.fetch;
g['fetch'] = (url: string, init?: RequestInit) =>
  nativeFetch(url, { ...init, headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9', ...(init?.headers ?? {}) } });

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const out = option('out') ?? 'bench/live';
const listFile = option('list');
const queries = listFile ? readFileSync(listFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean) : DEFAULT_QUERIES;
mkdirSync(out, { recursive: true });
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9çğıöşü]+/gi, '-').slice(0, 60);

for (const query of queries) {
  const file = join(out, `${slug(query)}.json`);
  if (existsSync(file)) continue;
  let last: SearchSnapshot | null = null;
  const started = Date.now();
  await runSearch(
    { listing: { title: query } },
    { ...DEFAULT_SETTINGS, disabledSources: SOURCES.map((s) => s.id).filter((id) => !OPEN_SOURCES.includes(id)), verifyTop: 0, expandAggregates: 2 },
    (s) => (last = s),
    new AbortController().signal,
  );
  const snap = last as SearchSnapshot | null;
  if (!snap) continue;
  writeFileSync(file, JSON.stringify({ query, listing: { title: query }, offers: snap.results.map((r) => r.offer), sources: snap.sources }));
  console.log(`${query}: ${snap.results.length} aday, ${Math.round((Date.now() - started) / 1000)} sn`);
}
