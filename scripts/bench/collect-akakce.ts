// Builds a labelled matching benchmark from Akakçe's own catalogue. Akakçe groups the offers of one
// product on one page; every store writes its own title there. Titles on the same page are the same
// product (positives), titles of other products in the same category are different products
// (negatives, some of them variants). Plain requests only, one every 2.5 seconds, backing off on HTTP 429; resumes an earlier run.
//
//   npm run bench:collect -- [--per-category=6] [--out=bench/akakce.json] [slug ...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DOMParser } from 'linkedom';
import { akakce } from '../../src/sources/akakce.ts';
import { astroIslandProps } from '../../src/sources/parse-utils.ts';
import { isObject, str, type JsonObject } from '../../src/sources/jsonld.ts';

export interface BenchSeller {
  readonly title: string;
  readonly price: number | null;
  readonly seller: string | null;
}

export interface BenchProduct {
  readonly code: number;
  readonly title: string;
  readonly brand: string | null;
  readonly price: number | null;
  readonly url: string;
  /** Akakçe's own attribute summary ("Materyal: Plastik, Hacim: 12 lt"). */
  readonly specs: string | null;
  readonly sellers: readonly BenchSeller[];
}

export interface BenchCategory {
  readonly slug: string;
  readonly name: string;
  /** Every product listed on the category page, sellers read for a sample of them. */
  readonly products: readonly BenchProduct[];
}

/** Technology, home, kitchen, clothing and shoes, beauty, baby, sports, tools: the owner's categories first. */
export const DEFAULT_CATEGORIES = [
  'cep-telefonu', 'kulaklik', 'akilli-saat', 'laptop-notebook', 'televizyon', 'tablet', 'monitor', 'bluetooth-hoparlor',
  'robot-supurge', 'fritoz', 'kahve-makinesi', 'blender', 'utu', 'sac-kurutma-makinesi', 'tras-makinesi',
  'cop-kovasi', 'tencere-seti', 'tava', 'termos', 'saklama-kabi', 'nevresim-takimi', 'hali', 'havlu', 'perde',
  'plaj-semsiyesi', 'kamp-sandalyesi', 'spor-ayakkabi', 'erkek-mont', 'kadin-canta', 'sirt-cantasi', 'erkek-tisort',
  'parfum', 'sampuan', 'lego', 'bebek-arabasi', 'kedi-mamasi', 'matkap', 'bisiklet', 'kitaplik', 'calisma-masasi',
  'mont', 'tisort', 'el-cantasi', 'kadin-ayakkabi', 'klozet-fircasi', 'deterjan', 'mop-kova-seti', 'banyo-seti',
];

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const ORIGIN = 'https://www.akakce.com';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

async function get(url: string): Promise<Document | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await wait(2500);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9' } });
      if (res.status === 429) {
        // Too many requests: back off (1, 2, 4 minutes) instead of pushing on.
        console.error(`  HTTP 429, ${60 * 2 ** attempt} sn bekleniyor`);
        await wait(60_000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) {
        console.error(`  HTTP ${res.status} ${url}`);
        return null;
      }
      return new DOMParser().parseFromString(await res.text(), 'text/html') as unknown as Document;
    } catch (e) {
      console.error(`  ${String(e)} ${url}`);
      return null;
    }
  }
  return null;
}

function categoryProducts(doc: Document): { name: string; products: Omit<BenchProduct, 'sellers'>[] } {
  const props = astroIslandProps(doc, 'CategoryPageView');
  const data = isObject(props?.['initialData']) ? props['initialData'] : null;
  const components = Array.isArray(data?.['components']) ? data['components'].filter(isObject) : [];
  const list = components.find((c) => c['type'] === 'productList');
  const first = Array.isArray(list?.['data']) && isObject(list['data'][0]) ? list['data'][0] : null;
  const raw = Array.isArray(first?.['products']) ? first['products'].filter(isObject) : [];
  const products = raw.flatMap((p: JsonObject) => {
    const title = str(p['name']);
    const url = str(p['url']);
    const code = num(p['code']);
    if (!title || !url || !code) return [];
    return [{ code, title, brand: str(p['mkName']), price: num(p['price']), url: new URL(url, ORIGIN).href, specs: str(p['descriptiveText']) }];
  });
  return { name: str(data?.['categoryName']) ?? '', products };
}

/** Deterministic sample: spread over the list so cheap, expensive, popular and rare products are all in. */
function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = items.length / count;
  return Array.from({ length: count }, (_, i) => items[Math.floor(i * step)] as T);
}

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const perCategory = Number(option('per-category') ?? 6);
const out = option('out') ?? 'bench/akakce.json';
const slugs = args.filter((a) => !a.startsWith('--'));

// Resumes: categories already in the output file with sellers read are kept and skipped.
const previous: BenchCategory[] = existsSync(out) ? (JSON.parse(readFileSync(out, 'utf8')) as { categories: BenchCategory[] }).categories : [];
const done = (c: BenchCategory) => c.products.filter((p) => p.sellers.length).length >= Math.min(perCategory, c.products.length) - 1;
const categories: BenchCategory[] = previous.filter(done);
const save = () => {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ collectedAt: new Date().toISOString(), categories }, null, 1));
};
for (const slug of slugs.length ? slugs : DEFAULT_CATEGORIES) {
  if (categories.some((c) => c.slug === slug)) continue;
  const doc = await get(`${ORIGIN}/${slug}.html`);
  if (!doc) continue;
  const { name, products } = categoryProducts(doc);
  console.log(`${slug}: ${products.length} ürün`);
  const withSellers = new Map<number, BenchSeller[]>();
  for (const p of spread(products, perCategory)) {
    const page = await get(p.url);
    if (!page) continue;
    const rows = akakce.parseProductPage?.(page, p.url).offers ?? [];
    withSellers.set(
      p.code,
      rows.map((o) => ({ title: o.title, price: o.price ?? o.memberPrice, seller: o.seller })),
    );
    console.log(`  ${rows.length} satıcı · ${p.title.slice(0, 70)}`);
  }
  categories.push({ slug, name, products: products.map((p) => ({ ...p, sellers: withSellers.get(p.code) ?? [] })) });
  save();
}

save();
console.log(`\n${categories.length} kategori → ${out}`);
