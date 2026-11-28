import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { compareIdentities, extractIdentity, rankOffers, scoreOffers } from '../../src/domain/index.ts';
import { readProductFromDocument } from '../../src/sources/product-reader.ts';
import { SOURCES, sourceById } from '../../src/sources/registry.ts';

// Pages saved from the owner's browser with the extension's diagnostics capture on 2026-11-23, for the
// search "Geseus Kovası Deterjan" (the Trendyol listing of a Geseus sensor bin with a toilet brush).
// See fixtures/capture-2026-11-23/README.md.
const page = (name: string): Document =>
  parseHTML(gunzipSync(readFileSync(new URL(`../fixtures/captures/2026-11-23/${name}.html.gz`, import.meta.url))).toString('utf8'))
    .document as unknown as Document;
const search = (id: string) => {
  const source = sourceById(id);
  if (!source) throw new Error(id);
  return source.parseSearch(page(`${id}-search`), source.searchUrl('Geseus Kovası Deterjan'));
};

describe('readers on pages captured in the owner’s browser', () => {
  it('Trendyol: embedded result data, brand apart', () => {
    const r = search('trendyol');
    expect(r.method).toBe('embedded-json');
    expect(r.offers).toHaveLength(3);
    expect(r.offers[0]).toMatchObject({
      title: 'Geseus Sensörlü Çöp Kovası Plastik 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası',
      price: 1469.9,
      shipping: 0,
    });
    expect(r.offers[0]?.listing.brand).toBe('Geseus');
    expect(r.offers[0]?.url).toMatch(/^https:\/\/www\.trendyol\.com\/geseus\/.*-p-939607088/);
  });

  it('Hepsiburada: product links with prices', () => {
    const r = search('hepsiburada');
    expect(r.offers.length).toBeGreaterThanOrEqual(3);
    expect(r.offers.every((o) => o.price !== null && o.url.startsWith('https://www.hepsiburada.com/'))).toBe(true);
    expect(r.offers.map((o) => o.title)).toContain('Geseus Sensörlü Çöp Kovası Plastik 18 Litre+Deterjan Hazneli Silikon Klozet Fırçası');
  });

  it('N11 and PttAVM: JSON-LD lists', () => {
    const n11 = search('n11');
    expect(n11.method).toBe('json-ld');
    expect(n11.offers[0]).toMatchObject({ price: 1188 });
    expect(n11.offers[0]?.listing.brand).toBe('Geseus');
    const ptt = search('pttavm');
    expect(ptt.offers).toHaveLength(5);
    expect(ptt.offers[0]).toMatchObject({ price: 1499.9, title: 'Sensörlü Çöp Kovası Plastik 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası' });
  });

  it('Cimri: result cards with the store that has the price', () => {
    const r = search('cimri');
    expect(r.method).toBe('cards');
    expect(r.offers).toHaveLength(6);
    expect(r.offers[1]).toMatchObject({ price: 1469.9, seller: 'Trendyol' });
    expect(r.offers[1]?.url).toMatch(/^https:\/\/www\.cimri\.com\/arama\?q=Geseus/);
  });

  it('Teknosa and IKEA: unrelated results are read but never matched', () => {
    const ref = extractIdentity({ title: 'Geseus Sensörlü Çöp Kovası Plastik 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası', brand: 'Geseus' });
    for (const id of ['teknosa', 'ikea']) {
      const r = search(id);
      expect(r.offers.length).toBeGreaterThan(10);
      expect(scoreOffers(ref, r.offers).filter((s) => s.match.sameProduct)).toHaveLength(0);
    }
  });

  it('product pages: N11, Trendyol and Hepsiburada', () => {
    const n11 = readProductFromDocument(page('n11-product'), 'https://www.n11.com/urun/x');
    expect(n11).toMatchObject({ price: 1188, inStock: true });
    expect(n11?.listing.brand).toBe('Geseus');
    // N11 writes "Fiyatları ve Özellikleri" after the name; the identity drops it.
    expect(extractIdentity(n11!.listing).title).toBe('Sensörlü Otomatik Plastik Çöp Kovası 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası Beyaz');
    const ty = readProductFromDocument(page('trendyol-product'), 'https://www.trendyol.com/x');
    expect(ty?.listing).toMatchObject({ brand: 'naft' });
    expect(ty?.price).toBe(180.13);
    const hb = readProductFromDocument(page('hepsiburada-product'), 'https://www.hepsiburada.com/x');
    expect(hb?.listing.brand).toBe('Owersea');
    expect(hb?.price).toBe(299);
    // gital names a wish by `name`: the shop's words go from it as from the identity.
    expect([n11, ty, hb].map((p) => p?.name)).toEqual([
      'Sensörlü Otomatik Plastik Çöp Kovası 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası Beyaz',
      'naft Ultra Büyük Eşya Mobilya Sarma Koruma Ambalaj Streci Taşıma Taşınma Koli Palet Streç 1000 gr 50x100',
      'Owersea Palet Streç 1000 gr 50 x 200 1kg Ultra Büyük Eşya Mobilya Sarma Koruma Ambalaj Streci',
    ]);
  });
});

describe('the Geseus search, all captured sources together', () => {
  // The owner's report: a metal detergent bucket was shown as "Birebir aynı" at 100%.
  const ref = extractIdentity({ title: 'Geseus Sensörlü Çöp Kovası Plastik 12 Litre + Deterjan Hazneli Silikon Klozet Fırçası - Fiyatı', brand: 'Geseus' });
  const offers = SOURCES.filter((s) => ['trendyol', 'hepsiburada', 'n11', 'pttavm', 'cimri', 'teknosa', 'ikea'].includes(s.id)).flatMap(
    (s) => s.parseSearch(page(`${s.id}-search`), s.searchUrl('x')).offers,
  );
  const ranked = rankOffers(scoreOffers(ref, offers));

  it('lists only the 12-litre set as the same product', () => {
    const same = ranked.filter((s) => s.match.band === 'same');
    expect(same.length).toBeGreaterThanOrEqual(3);
    for (const s of same) expect(s.offer.title).toMatch(/12 Litre/);
  });

  it('keeps the 18-litre set as "Neredeyse aynı" with the capacity named', () => {
    const big = ranked.filter((s) => /18 Litre/.test(s.offer.title));
    expect(big.length).toBeGreaterThan(0);
    for (const s of big) {
      expect(s.match.band).toBe('near');
      expect(s.match.reasons.some((r) => r.text.startsWith('Hacim farklı'))).toBe(true);
    }
  });

  it('never calls a detergent bucket, the slim 9-litre bin or another product the same', () => {
    const detergent = extractIdentity({ title: 'Yıldıray Metal Metal Bölmeli Çamaşır Bulaşık Deterjan Kovası Krem Tek Ebat', price: 899 });
    expect(compareIdentities(ref, detergent).sameProduct).toBe(false);
    for (const s of ranked.filter((x) => /Slim|9 Lt/.test(x.offer.title))) expect(s.match.sameProduct).toBe(false);
  });
});
