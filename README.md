<div align="center">

<img src="public/icons/icon-128.png" alt="gital uygun fiyat: fiyat etiketli hasır sepet" width="96">

# gital uygun fiyat

### Baktığın ürünü başka mağazalarda bulan Edge eklentisi.

*A personal Edge extension that finds the same product across Turkish stores
and ranks it by what you would really pay.*

[![ci](https://github.com/topraksv/gital-fiyat/actions/workflows/ci.yml/badge.svg)](https://github.com/topraksv/gital-fiyat/actions/workflows/ci.yml)
[![sürüm](https://img.shields.io/github/package-json/v/topraksv/gital-fiyat?label=s%C3%BCr%C3%BCm&color=A55335)](CHANGELOG.md)
[![Edge 123+](https://img.shields.io/badge/Edge-123%2B-0F0F0D)](#edgee-yükleme)
[![Proprietary](https://img.shields.io/badge/license-proprietary-A55335)](LICENSE)

<br>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/sonuclar-dark.png"><img src="assets/screenshots/sonuclar-light.png" alt="Panel: aranan ürün, senin ödeyeceğin en uygun fiyat ve bakılan mağazalar" width="300"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/teklifler-dark.png"><img src="assets/screenshots/teklifler-light.png" alt="Aynı ürünün teklifleri, en ucuzu üstte, üyelik fiyatı ve kargosuyla" width="300"></picture>
</p>

<sub>Görüntüler eklentinin kendisinden alındı. Ürün, satıcılar ve fiyatlar uydurmadır.</sub>

</div>

---

Kişisel kullanım için bir Microsoft Edge eklentisi. Beğendiğin ürünü Türkiye'deki karşılaştırma sitelerinde ve mağazalarda arar, aynı ürünü bulur, senin ödeyeceğin tutara göre sıralar; benzerlerini benzerlik yüzdesiyle ayırır, uzak sonuçları gizler. Arama motoru [gital](https://github.com/topraksv/gital) ile ortaktır. Analitik, reklam ve affiliate yok.

- **Karşılaştırma sitesi:** Akakçe
- **Mağazalar:** Trendyol, Hepsiburada, Amazon TR, N11, PttAVM, MediaMarkt, Vatan Bilgisayar, Teknosa, IKEA, İtopya,
  Gürgençler, Koçtaş, Karaca, Vivense, D&R, Kitapyurdu, LC Waikiki, Koton, DeFacto, FLO, Gratis

## Edge'e yükleme

1. Terminalde proje klasöründe şunları çalıştır:
   ```
   npm install
   npm run build
   ```
2. Edge'de `edge://extensions` adresini aç ve **Geliştirici modu**nu aç (sol altta).
3. **Paketlenmemiş öğe yükle**'ye tıkla ve projedeki `dist` klasörünü seç.
4. Araç çubuğundaki yapboz simgesinden **gital uygun fiyat**'ı sabitle.

Kod değiştikten sonra `npm run build` çalıştır ve `edge://extensions` sayfasında eklentinin **Yeniden yükle** düğmesine bas.

## Kullanım

- **Simge:** Bir ürün sayfasındayken araç çubuğundaki simgeye bas. Panel açılır ve ürünü kendiliğinden arar. Ürün sayfasında değilsen (ör. Google) bekler; ürünün adını, model kodunu ya da linkini yazarsın. Yazdığın aramada ("karcher buharlı temizleyici") bulunan modeller listelenir: her biri en ucuz fiyatı ve kaç mağazada satıldığıyla; birine dokununca o modelin bütün fiyatları aranır.
- **Sayfadaki düğme:** Ürün sayfalarında sağ altta **Uygun Fiyatı Bul** düğmesi var.
- **Sağ tık:** Seçtiğin metne sağ tıklayıp **gital uygun fiyat ile ara**'yı seçebilirsin. Arama kutusuna yazmışsın gibi önce o metne uyan modeller listelenir.
- **Panel açıkken** sayfa değiştirmen aramayı değiştirmez. Yeni sayfadaki ürünü aramak için **Bu Sayfadaki Ürünü Ara**'ya bas.

Sonuçlar tek listede, üç başlık altında:

| Başlık | Ne var |
|---|---|
| **Aynı** | Aradığın ürünün kendisi, en ucuzu üstte. Rengini yazmayan ilan etiketiyle burada durur |
| **Benzer** | Aynı ürünün başka seçeneği: renk, beden, kapasite, set ya da garanti farkı. Kart farkı yazar |
| **Başka modeller** | Ürün az bulunduysa ve cinsi kalabalıksa, markanın aynı cins en yakın 10 modeli |

Başka ürünler, parçalar ve aksesuarlar hiçbir grupta gösterilmez; listenin sonu kaçının gizlendiğini yazar.
Her teklifin "Neden?" açıklaması var.

- **Sana maliyeti:** Fiyatlar senin ödeyeceğin tutardır: işaretlediğin üyeliğin fiyatı ve kargo dahil. Üyeliksiz fiyat üstü çizili görünür. En uygun fiyat kartı fiyatı önceki aramalarınla karşılaştırır ve BDDK taksit sınırını gösterir.
- **Aynı / Farklı:** Bir eşleşme yanlışsa karttaki düğmeye bas; "Farklı" dediğin ilan "Başka modeller"e iner. O çift bir daha hep senin dediğin gibi sayılır. Düzeltmelerini Ayarlar → Tanılama'dan dışa aktarabilirsin.
- **Kabul ettiklerim (Ayarlar):** Renk, beden, ithalatçı garanti ya da yenilenmiş farkı senin için önemli değilse işaretle; puan düşürmez.
- **Karşılaştır:** Kartlardan 2-4 teklif seç; özellikleri yan yana görürsün.
- **Takip Et:** Fiyat düşünce, hedef fiyata inince, stoğa girince ya da en ucuz mağaza değişince bildirim gelir. Kontrol 30 dakikada bir, tam arama 6 saatte bir yapılır. Edge kapalıyken çalışması için: `edge://settings/system` → "Microsoft Edge kapatıldığında arka plan uzantılarına ve uygulamalarına devam et".
- **Sepet:** Birden çok ürünü ekle; aynı mağazadan alınanların kargosunu bir kez sayarak en ucuz dağılımı gösterir.

## Görünüm

Gital, Helix, Fiala ve Notal ile aynı tasarım dilini taşır. Tema (Sistem, Açık, Koyu) ve palet (Amber, Petrol, Adaçayı) Ayarlar'dan seçilir. Panelin arkasında yavaşça hareket eden bir zemin var, hareketi ve kartların saydamlığı kapatılabilir.

## Geliştirme

Node 22 (`.nvmrc`). Kararlar ve belgeler özel aynada (`docs/`).

| Komut | İş |
|---|---|
| `npm run verify` | Tip denetimi, kapsamalı testler, lint ve boyut sınırı, gital'daki motor kopyasının güncel olduğu |
| `npm run build` | Eklentiyi `dist` içine paketler |
| `npm run release:gital` | Arama motorunu gital'a (`src/engine`) yazar ve gital'ın kapısını çalıştırır |
| `npm run eval -- "<ürün ya da link>"` | Aramayı açık kaynaklarla canlı dener |
| `npm run bench -- bench/akakce-2026-11-23.json.gz` | Eşleştirmeyi Akakçe ölçüm setinde ölçer |
| `npm run bench:review -- bench/live-2026-11-23` | Canlı aday havuzlarında hangi grupta kaç sonuç olduğunu gösterir |
| `npm run replay -- <tanılama klasörü>` | Tarayıcıdan kaydedilen sayfaları yeniden puanlar |
| `npm run pair -- "aranan" "aday"` | İki başlığın karşılaştırmasını ayrıntılı gösterir |

## Klasörler

| Yol | İçerik |
|---|---|
| `src/domain` | Arama motoru: ürün kimliği, eşleştirme, ilgililik, puan, sorgular, sepet planı. Tarayıcıdan bağımsız; gital da kullanır |
| `src/sources` | Mağaza ve karşılaştırma sitesi okuyucuları |
| `src/services`, `src/data`, `src/ui`, `src/app` | Eklentinin kendisi: sayfa getirme, kayıtlar, yan panel, giriş noktaları |
| `public` | Manifest, panel sayfaları, simgeler, yazı tipleri |
| `bench` | Ölçüm setleri: Akakçe çiftleri ve canlı aday havuzları |
| `tests` | Testler; gerçek mağaza sayfaları `tests/fixtures` altında |

## Lisanslar ve kaynaklar

- **Yazılım:** tescilli, bkz. [LICENSE](LICENSE).
- **Kelime listesi:** FrequencyWords, Hermit Dave, MIT lisansı; kaynak OpenSubtitles 2018 (`scripts/lexicon/build-lexicon.mjs`).
- **Marka listesi:** Akakçe kategori sayfalarındaki marka filtrelerinden (`scripts/lexicon/harvest-brands.mjs`).
- **Logo:** gital'ın kendi varlıklarından.
