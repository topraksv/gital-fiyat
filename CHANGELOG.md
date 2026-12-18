# Değişiklik Kaydı

Her sürümde neyin değiştiği, en yeni üstte. Sürüm numarası `package.json` ve `public/manifest.json` içindedir;
numarayı sahip verir, verilmediyse değişiklik mevcut sürüme eklenir.

Notlar kısa tutulur: ne değişti, tek cümle. Sebebi ve ölçümü commit'te.

## 0.5.0

- Takipteki bir ürünün fiyatı ve stoğu aynı anda değişince tek bildirim geliyor, ikincisi birincisini silmiyor.
- Bildirime tıklayınca tükendiği bilinmeyen en ucuz ilan açılıyor. Tükenmiş bir ilan açılmıyor.
- Tükenen bir ilanın sayfası fiyat göstermese de tükendiği okunuyor.
- Milimetreyle yazılan ölçüler ("600x300 mm") santimetreye çevriliyor; karşılaştırma tablosu artık on kat büyük göstermiyor ve aynı ürünün cm ile yazılmış ilanıyla eşleşiyor.
- Tükenmiş bir ilan fiyatsız bir sayfayla stoğa dönünce eski fiyatı güncel fiyat sayılmıyor; fiyatı okunana kadar tükenmiş kalıyor.
- Takip kartında yazan mağaza, bağlantının açtığı mağaza oluyor.
- "7,25 ml", "1.25 kg", "8.25W" gibi ondalık ölçüler artık 25 olarak okunmuyor; 1,25 kg ile 1250 g aynı sayılıyor.
- "1.000 ml" ile "1000 ml", "1.000 gr" ile "1000 gr", "1.000 lt" ile "1000 lt", "2.200 W" ile "2200 W" aynı ölçü sayılıyor.
- Karşılaştırma tablosundaki ondalık ölçüler ve aramadaki mililitre "7,5 ml" diye virgülle yazılıyor, "7.5 ml" diye değil.
- Sepette birden fazla adet alınan üründe en ucuz mağaza, kargo bir kez sayılarak seçiliyor.
- Gram, kilogram, litre ve mililitre farkı olan ürünler (200 gr ile 100 gr, 1 lt ile 500 ml) artık "aynı ürün" sayılmıyor; 1 kg ile 1000 g aynı sayılıyor.
- Takipteki bir ilan başka bir ürünün sayfasına dönmüşse o sayfanın fiyatı ilana yazılmıyor.
- Takip kontrolünde okunamayan bir mağazanın ilanı listeden düşmüyor, bu yüzden yanlış "fiyat düştü" bildirimi gelmiyor.
- Liste boşken nedeni yazılıyor: filtre gizlediyse, bulunanlar ilgisizse ya da mağazalara ulaşılamadıysa "bulunamadı" denmiyor.
- Hedef fiyat "4.500" diye yazılınca 4,5 TL değil 4.500 TL olarak kaydediliyor.
- Yanıt vermeyen bir ürün görseli aramanın bitmesini 10 saniyeden fazla bekletmiyor.

- Sepetin toplam fiyatı yüzde birden fazla değişince tek bir bildirim geliyor; stoktan düşen bir ürün yüzünden yanlış "ucuzladı" bildirimi gelmiyor.
- Ayarlar'daki "Arka plan ayrıştırma testi" düğmesi kalktı: arka plan kontrolü artık her zaman bu belgeyi kullanıyor ve düğme çalışan bir kontrolü yarıda kesebiliyordu.
- Sık aranan bir ürünün fiyat geçmişi, 500'den fazla ürün arandığında artık silinmiyor; en uzun süredir aranmayan siliniyor.
- Tanılama kaydı, Trendyol'un sayfaya yazdığı IP adresini ve şehri de siliyor.
- Aynı anda verilen iki eşleşme kararı ya da aynı anda biten iki arama artık birbirinin kaydını silmiyor.
- Yazılan aramada modeller mağazalar cevap verdikçe listeleniyor; bir modelin fiyatlarından "Modellere dön" ile listeye dönülüyor.
- Takipten ya da sepetten çıkarılan ürün, 10 saniye içinde "Geri al" ile hedef fiyatı ve geçmişiyle geri geliyor.
- Ayarlar değiştiği anda kaydediliyor; "Kaydet" düğmesi kalktı.
- Panelde sorgu, süre ve benzerlik yüzdesi satırları gösterilmiyor; hata mesajları teknik ayrıntı yerine ne yapılacağını yazıyor.
- Yarıda kalan arama, panel yeniden açılınca çalışıyormuş gibi görünmüyor; o ana kadar bulunanları gösteriyor.
- Üye fiyatıyla takip edilen üründe sayfa fiyatı değişince yanlış "hedef fiyata indi" bildirimi gelmiyor; yanıt vermeyen sayfanın kontrolü 10 saniyede bırakılıyor.
- Arka plan kontrolü ile panel aynı anda yazınca takip ya da sepet kaydı kaybolmuyor.

## 0.4.0

- Ürünün adı sayfanın kendi adından alınıyor ("LEGO Star Wars: Millennium Falcon" kesilmiyor); Amazon'un büyük resmi alınıyor, telefonun Amazon sayfası da okunuyor; liradan başka para birimindeki fiyat okunmuyor.
- gital'ın web sürümündeki istek panelinden gelen arama, eklentinin panelinde açılıyor; bağlantısı olmayan istek, adı panele yazılmış gibi model listesiyle açılıyor.
- Sonuçlar tek listede üç başlıkla: "Aynı" aranan ürünün kendisi, en ucuzu üstte; "Benzer" aynı ürünün başka rengi, bedeni, kapasitesi ya da garantisi; "Başka modeller" yalnız ürün az bulunup cinsi kalabalıksa, markanın en yakın 10 modeli. Sekmeler ve yüzde halkası kalktı; kart farkı yazıyor.
- Başka ürünler, parçalar ve aksesuarlar hiçbir grupta gösterilmiyor; kaç ilanın gizlendiği listenin sonunda yazıyor.
- Arama ürünün cinsini satan mağazalara gidiyor ve sorulan mağazalar panelde görünüyor; giyim, ev, kitap, elektronik ve kozmetik mağazaları eklendi.
- Cimri kaldırıldı. Akakçe yalnız arka planda mağaza ilanı bulmak için soruluyor ve panelde görünmüyor; oradan gelen teklif, mağazanın kendi sayfası doğrulayınca mağazanın adı ve bağlantısıyla gösteriliyor. En ucuz 15 teklif mağaza sayfasında doğrulanıyor.
- Panele yazılan arama tek ürün değil bulunan modelleri listeliyor: her model bir satır, en ucuz fiyatı ve kaç mağazada satıldığıyla; satıra dokununca o modelin bütün fiyatları aranıyor. Tür, marka ya da model yazmayan metinde daha belirgin yazmak isteniyor.
- Rengini yazmayan ilan "Aynı"da etiketle duruyor ve rengi yazan ilan varken en ucuz fiyat sayılmıyor; set, cinsiyet/yaş sürümü ve başka aroma "Benzer"de.
- Tişört, gömlek ve sweatshirt; nevresim ile pike; mama sandalyesi ile biberon; yoga matı ile pilates topu; kedi ile köpek maması ayrı ürün türü: birini arayınca öbürü listelenmiyor. Mont ile ceket tek tür, çünkü mağazalar aynı ürüne ikisini de diyor.
- "X ile uyumlu", "yedek" ve parça adıyla biten ya da ürün türünün hemen ardından parçasını adlandıran ("Robot Süpürge Bataryası") ilanlar aksesuar sayılıyor; bir ürünün kodunu taşıyan filtre o ürün sanılmıyor.
- Farklı ürün hatlarının model kodları ("SMS4HVI33E" ile "MUM58359"), seri numaraları ("3000 Serisi") ve kısa model adları ("MX Master" ile "MX Anywhere") ayırt ediliyor.
- Diğer satıcıların fiyatının çok altındaki ilan parça ya da sahte ilan sayılıp gösterilmiyor; eşik sabit bir yüzde değil, o aramanın fiyatlarından çıkıyor; fiyatlar adet başına karşılaştırılıyor.
- Bebek bezinde numara ayırt ediliyor; Prima, Pampers olarak tanınıyor; LEGO ve Korkmaz marka sayılıyor.
- Bir kaynakta ikinci, gevşek sorgu yalnız ilki yeterince sonuç getirmediğinde gönderiliyor.
- Kuruşlu fiyat iki haneyle yazılıyor ("2.638,9 TL" değil "2.638,90 TL"); bildirimlerde de.
- Tanılama kaydı, sayfalardaki e-posta, adres ve oturum bilgileriyle mağazaların sayfaya gömdüğü anahtar, şifre ve form jetonlarını silerek kaydediliyor.
- Ayarlar > Tanılama'da "Test modunu aç": ürün listesini sırayla, yavaşça arar; sayfaları temizleyip İndirilenler'e kaydeder.
- Takip, bildirim, fiyat geçmişi, sepet planı, "Sana maliyeti", "Aynı / Farklı" düzeltmeleri, karşılaştırma ve kaynak sağlığı.
