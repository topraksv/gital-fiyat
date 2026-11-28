// Collects brand names from Akakçe category pages (the "Markası" filter and the brand of every listed
// product) into reference/wordlists/akakce-brands.txt. Plain requests, one every 2.5 seconds, with
// back-off on HTTP 429. build-lexicon.mjs turns the list into src/domain/dictionaries/brand-data.ts.
//
//   node scripts/lexicon/harvest-brands.mjs [slug ...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const CATEGORIES = [
  'cep-telefonu', 'kulaklik', 'akilli-saat', 'laptop-notebook', 'televizyon', 'tablet', 'monitor', 'bluetooth-hoparlor',
  'robot-supurge', 'fritoz', 'blender', 'utu', 'sac-kurutma-makinesi', 'cop-kovasi', 'tencere-seti', 'tava', 'termos',
  'saklama-kabi', 'nevresim-takimi', 'hali', 'havlu', 'perde', 'plaj-semsiyesi', 'kamp-sandalyesi', 'spor-ayakkabi',
  'erkek-mont', 'sirt-cantasi', 'erkek-tisort', 'parfum', 'sampuan', 'bebek-arabasi', 'kedi-mamasi', 'matkap', 'bisiklet',
  'kitaplik', 'calisma-masasi', 'mont', 'tisort', 'el-cantasi', 'banyo-seti', 'kopek-mamasi', 'oyuncak', 'lego',
  'kahve-makinesi', 'cay-makinesi', 'supurge', 'buzdolabi', 'camasir-makinesi', 'bulasik-makinesi', 'klima',
  'mikrodalga-firin', 'oyun-konsolu', 'fotograf-makinesi', 'yazici', 'mouse', 'klavye', 'harici-disk', 'ekran-karti',
  'powerbank', 'sarj-cihazi', 'kadin-ayakkabi', 'erkek-ayakkabi', 'cocuk-ayakkabi', 'kadin-elbise', 'pantolon',
  'erkek-gomlek', 'sweatshirt', 'esofman', 'gunes-gozlugu', 'kol-saati', 'cuzdan', 'valiz', 'makyaj', 'cilt-bakim',
  'deodorant', 'dis-fircasi', 'tras-bicagi', 'bebek-bezi', 'mama-sandalyesi', 'oto-koltugu', 'kosu-bandi', 'dambil',
  'yoga-mati', 'cadir', 'uyku-tulumu', 'mangal', 'bahce-mobilyasi', 'koltuk-takimi', 'yatak', 'sandalye', 'masa',
  'gardirop', 'avize', 'lamba', 'yastik', 'battaniye', 'bornoz', 'nevresim', 'catal-bicak-takimi', 'yemek-takimi',
  'bardak', 'kupa', 'cay-takimi', 'su-isitici', 'tost-makinesi', 'dograyici', 'mutfak-robotu', 'airfryer',
];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const OUT = 'reference/wordlists/akakce-brands.txt';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s) =>
  // &amp; last, or "&amp;lt;" would become "<".
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Brand names in the page's Astro props: filter groups named "Markası" and product mkName fields. */
function brandsIn(html) {
  const found = new Set();
  for (const m of html.matchAll(/props="([^"]*)"/g)) {
    let text;
    try {
      text = decode(m[1]);
    } catch {
      continue;
    }
    for (const b of text.matchAll(/"mkName":\[0,"([^"]{2,40})"\]/g)) found.add(b[1]);
    // The brand filter group runs until the next group's "showMore".
    for (const g of text.matchAll(/"name":\[0,"Markas[ıi]"\]/g)) {
      const end = text.indexOf('"showMore"', g.index + 60);
      const group = text.slice(g.index, end > 0 ? end : g.index + 20000);
      for (const b of group.matchAll(/"name":\[0,"([^"]{2,40})"\]/g)) if (!/^Markas/.test(b[1])) found.add(b[1]);
    }
  }
  return found;
}

const slugs = process.argv.slice(2).length ? process.argv.slice(2) : CATEGORIES;
const brands = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean) : []);
for (const slug of slugs) {
  let html = null;
  for (let attempt = 0; attempt < 4 && html === null; attempt++) {
    await wait(2500);
    const res = await fetch(`https://www.akakce.com/${slug}.html`, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR' } }).catch(() => null);
    if (res?.status === 429) {
      console.error(`${slug}: 429, bekleniyor`);
      await wait(60_000 * 2 ** attempt);
      continue;
    }
    if (!res?.ok) {
      console.error(`${slug}: HTTP ${res?.status ?? 'hata'}`);
      break;
    }
    html = await res.text();
  }
  if (!html) continue;
  const found = brandsIn(html);
  for (const b of found) brands.add(b.trim());
  console.log(`${slug}: ${found.size} marka (toplam ${brands.size})`);
  mkdirSync('reference/wordlists', { recursive: true });
  writeFileSync(OUT, [...brands].sort((a, b) => a.localeCompare(b, 'tr')).join('\n') + '\n');
}
