# Değişiklik Kaydı

Her sürümde neyin değiştiği, en yeni üstte. Sürüm numarası `package.json` ve `public/manifest.json` içindedir;
numarayı sahip verir, verilmediyse değişiklik mevcut sürüme eklenir.

Notlar kısa tutulur: ne değişti, tek cümle. Sebebi ve ölçümü commit'te.

## 0.4.0

- Ürünün adı sayfanın kendi adından alınıyor ("LEGO Star Wars: Millennium Falcon" kesilmiyor); Amazon'un büyük resmi alınıyor, telefonun Amazon sayfası da okunuyor; liradan başka para birimindeki fiyat okunmuyor.
- gital'ın web sürümündeki istek panelinden gelen arama, eklentinin panelinde açılıyor.
- Sonuçlar artık her aramada bütün olarak değerlendiriliyor: başka cins ürünler ve başka ürünlerin aksesuarları gizleniyor, "Benzer" en yakın 20, "Az benzer" en yakın 12 sonucu gösteriyor.
- "X ile uyumlu", "yedek" ve parça adıyla biten ilanlar aksesuar sayılıyor; bir ürünün kodunu taşıyan filtre o ürün sanılmıyor.
- Farklı ürün hatlarının model kodları ("SMS4HVI33E" ile "MUM58359"), seri numaraları ("3000 Serisi") ve kısa model adları ("MX Master" ile "MX Anywhere") ayırt ediliyor.
- Aranan ürünün fiyatının çok altındaki "aynı ürün" ilanı parça ya da yanlış ilan sayılıp "Az benzer"e iniyor; fiyatlar paket başına değil adet başına karşılaştırılıyor.
- Bebek bezinde numara ayırt ediliyor; Prima, Pampers olarak tanınıyor; LEGO ve Korkmaz marka sayılıyor.
- Bir kaynakta ikinci, gevşek sorgu yalnız ilki yeterince sonuç getirmediğinde gönderiliyor.
- Tanılama kaydı, sayfalardaki e-posta, adres ve oturum bilgileriyle mağazaların sayfaya gömdüğü anahtar, şifre ve form jetonlarını silerek kaydediliyor.
- Takip, bildirim, fiyat geçmişi, sepet planı, "Sana maliyeti", "Aynı / Farklı" düzeltmeleri, karşılaştırma ve kaynak sağlığı.
