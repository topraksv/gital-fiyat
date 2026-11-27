# gital uygun fiyat

Kişisel kullanım için bir Microsoft Edge eklentisi. Beğendiğin ürünü Türkiye'deki karşılaştırma sitelerinde ve mağazalarda arar, aynı ürünü bulur, senin ödeyeceğin tutara göre sıralar; benzerlerini benzerlik yüzdesiyle ayırır, uzak sonuçları gizler. Arama motoru [gital](https://github.com/topraksv/gital) ile ortaktır. Analitik, reklam ve affiliate yok.

- **Karşılaştırma siteleri:** Akakçe, Cimri
- **Mağazalar:** Trendyol, Hepsiburada, Amazon TR, N11, PttAVM, MediaMarkt, Vatan, Teknosa, IKEA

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

- **Simge:** Bir ürün sayfasındayken araç çubuğundaki simgeye bas. Panel açılır ve ürünü kendiliğinden arar. Ürün sayfasında değilsen (ör. Google) bekler; ürünün adını, model kodunu ya da linkini yazarsın.
- **Sayfadaki düğme:** Ürün sayfalarında sağ altta **Uygun fiyatı bul** düğmesi var.
- **Sağ tık:** Seçtiğin metne sağ tıklayıp **gital uygun fiyat ile ara**'yı seçebilirsin.
- **Panel açıkken** sayfa değiştirmen aramayı değiştirmez. Yeni sayfadaki ürünü aramak için **Bu sayfadaki ürünü ara**'ya bas.

Sonuçlar dört grupta:

| Grup | Benzerlik | Ne var |
|---|---|---|
| **Birebir aynı** | %95 ve üstü | Aradığın ürünün kendisi, en ucuzu üstte |
| **Neredeyse aynı** | %75-94 | Aynı ürün; renk, beden, paket ya da garanti farkı var |
| **Benzer ürün** | %45-74 | Aynı cins, yakın fiyatlı başka ürünler (en yakın 20) |
| **Az benzer** | %45 altı | Bu ürünün aksesuarları, çok farklı fiyatlı aynı cins ürünler (en yakın 12) |

Başka cins ürünler ve başka ürünlerin aksesuarları gösterilmez; "Az benzer" sekmesi kaçının gizlendiğini yazar.

Her teklifte bir benzerlik halkası ve "Neden %X?" açıklaması var.

- **Sana maliyeti:** Fiyatlar senin ödeyeceğin tutardır: işaretlediğin üyeliğin fiyatı ve kargo dahil. Üyeliksiz fiyat üstü çizili görünür. En uygun fiyat kartı fiyatı önceki aramalarınla karşılaştırır ve BDDK taksit sınırını gösterir.
- **Aynı / Farklı:** Bir eşleşme yanlışsa karttaki düğmeye bas. O çift bir daha hep senin dediğin gibi sayılır. Düzeltmelerini Ayarlar → Tanılama'dan dışa aktarabilirsin.
- **Kabul ettiklerim (Ayarlar):** Renk, beden, ithalatçı garanti ya da yenilenmiş farkı senin için önemli değilse işaretle; puan düşürmez.
- **Karşılaştır:** Kartlardan 2-4 teklif seç; özellikleri yan yana görürsün.
- **Takip et:** Fiyat düşünce, hedef fiyata inince, stoğa girince ya da en ucuz mağaza değişince bildirim gelir. Kontrol 30 dakikada bir, tam arama 6 saatte bir yapılır. Edge kapalıyken çalışması için: `edge://settings/system` → "Microsoft Edge kapatıldığında arka plan uzantılarına ve uygulamalarına devam et".
- **Sepet:** Birden çok ürünü ekle; aynı mağazadan alınanların kargosunu bir kez sayarak en ucuz dağılımı gösterir.

## Geliştirme

Node 22 (`.nvmrc`). Kararlar ve belgeler özel aynada (`docs/`).

| Komut | İş |
|---|---|
| `npm run verify` | Tip denetimi, kapsamalı testler ve lint sınırı |
| `npm run build` | Eklentiyi `dist` içine paketler |
| `npm run eval -- "<ürün ya da link>"` | Aramayı açık kaynaklarla canlı dener |
| `npm run bench -- bench/akakce-2026-11-23.json` | Eşleştirmeyi Akakçe ölçüm setinde ölçer |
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
- **Yazı tipleri:** Inter ve IBM Plex Serif, SIL Open Font License (`public/fonts/*-OFL.txt`).
- **Kelime listesi:** FrequencyWords, Hermit Dave, MIT lisansı; kaynak OpenSubtitles 2018 (`scripts/lexicon/build-lexicon.mjs`).
- **Marka listesi:** Akakçe kategori sayfalarındaki marka filtrelerinden (`scripts/lexicon/harvest-brands.mjs`).
- **Logo:** gital'ın kendi varlıklarından.
