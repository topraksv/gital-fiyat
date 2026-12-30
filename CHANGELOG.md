# Değişiklik Kaydı

Her sürümde neyin değiştiği, en yeni üstte. Sürüm numarası `package.json` ve `public/manifest.json` içindedir;
numarayı sahip verir, verilmediyse değişiklik mevcut sürüme eklenir.

Notlar kısa tutulur: ne değişti, tek cümle. Sebebi ve ölçümü commit'te.

## 0.7.0

- Seçim göstergesi giderken uzuyor, varınca yerine oturuyor.
- Biten işin onayı düğmede çizilerek geliyor.

## 0.6.0

- Sayfada seçtiğin yazıyı sağ tıkla arayınca önce o yazıya uyan modeller listeleniyor, arama kutusuna yazmışsın gibi. Önceden yazının tamamı tek bir ürün sayılıyordu.
- Uzantının işareti yeniden çizildi: örgü sepetin üstünde artık bir fiyat etiketi var, Gital'in simgesinden ayrılıyor.
- Ayarlar'a "Görünüm" bölümü geliyor. Tema (Sistem, Açık, Koyu) ve renk paleti (Amber, Petrol, Adaçayı) oradan seçiliyor. Önceden yalnızca koyu görünüm vardı.
- Panelin arkasında yavaşça hareket eden bir zemin var, kartlar cam gibi görünüyor. "Canlı zemin" hareketi durduruyor, "Saydamlığı azalt" kartları düz renkle çiziyor.
- Yazılar bilgisayarın kendi yazı tipiyle gösteriliyor.
- Ayarlar arama sonuçlarının üstünde değil, kendi ekranında açılıyor.
- Takipten ya da sepetten çıkarılan ürün için "Geri Al" artık 10 değil 6 saniye bekliyor. Art arda çıkarılan ürünlerin her biri ayrı ayrı geri alınıyor.
- Ctrl+Z en son çıkarılan ürünü geri getiriyor.
- "Takip ettiklerim"de son bakışından beri ucuzlayan ürünün eski fiyatı üstü çizili, yanında yeni fiyatı ve düşüş yüzdesi yazıyor.
- Mağaza sayfalarındaki "Uygun Fiyatı Bul" düğmesi sistemin temasına göre açık ya da koyu görünüyor.
- Aramada en uygun fiyat kartı mağaza ilerlemesinin üstünde, ilk ekranda duruyor. Hiçbir şey bulunamadıysa bunu söyleyen yazı da orada çıkıyor.
- Karşılaştırmada iki teklif kaydırmadan sığıyor, hiçbir teklifte bilgisi olmayan satır gösterilmiyor. Daha çok teklifte tablonun kenarı solarak devamı olduğunu gösteriyor; hareket azaltılmışken ya da "Saydamlığı azalt" açıkken solmuyor.
- Hedef fiyat binlik noktasıyla görünüyor (5.000), hata veren takip kontrolü kırmızı yazıyla bildiriliyor.
- Listede aynı ürünün daha ucuz ama bilgisi eksik ilanı varsa en uygun fiyat kartı bunu söylüyor ("3 ilan daha ucuz, garantisi yazmıyor").
- Takipte hedef fiyat alanının adı artık yanında yazıyor.
- Klavyeyle bir ürün çıkarınca odak listede kalıyor, sıradaki ürüne geçiyor.
- Başka bir ekran açıkken biten arama da fiyat geçmişine ve takipteki ürünün fiyatına yazılıyor. Önceden yazılmıyordu.
- Uzantı Edge 123 ve sonrasında çalışıyor. Önceden 116 yetiyordu.

## 0.5.0

- Takipteki bir ürünün fiyatı ve stoğu aynı anda değişince tek bildirim geliyor. İkincisi birincisini silmiyor.
- Bildirime tıklayınca tükendiği bilinmeyen en ucuz ilan açılıyor. Tükenmiş bir ilan açılmıyor.
- Tükenen bir ilanın sayfası fiyat göstermese de tükendiği okunuyor.
- Tükenmiş bir ilan fiyatsız bir sayfayla stoğa dönünce eski fiyatı güncel sayılmıyor. Fiyatı okunana kadar tükenmiş kalıyor.
- Takip kartında yazan mağaza, bağlantının açtığı mağaza oluyor.
- Takipteki bir ilan başka bir ürünün sayfasına dönmüşse o sayfanın fiyatı ilana yazılmıyor.
- Takip kontrolünde okunamayan bir mağazanın ilanı listeden düşmüyor. Bu yüzden yanlış "fiyat düştü" bildirimi gelmiyor.
- Üye fiyatıyla takip edilen üründe sayfa fiyatı değişince yanlış "hedef fiyata indi" bildirimi gelmiyor.
- Yanıt vermeyen bir mağaza sayfasının kontrolü 10 saniyede bırakılıyor.
- Arka plan kontrolü ile panel aynı anda yazınca takip ya da sepet kaydı kaybolmuyor.
- Sepetin toplam fiyatı yüzde birden fazla değişince tek bildirim geliyor. Stoktan düşen bir ürün yüzünden yanlış "ucuzladı" bildirimi gelmiyor.
- Sepette birden fazla adet alınan üründe en ucuz mağaza, kargo bir kez sayılarak seçiliyor.
- Takipten ya da sepetten çıkarılan ürün, 10 saniye içinde "Geri al" ile hedef fiyatı ve geçmişiyle geri geliyor.
- Hedef fiyat "4.500" diye yazılınca 4.500 TL olarak kaydediliyor. Önce 4,5 TL sayılıyordu.
- "7,25 ml", "1.25 kg", "8.25W" gibi ondalık ölçüler artık 25 olarak okunmuyor.
- Aynı ölçünün farklı yazılışları aynı sayılıyor: "1.000 ml" ile "1000 ml", "2.200 W" ile "2200 W", 1 kg ile 1000 g.
- Gram, kilogram, litre ya da mililitresi farklı ürünler (200 gr ile 100 gr, 1 lt ile 500 ml) artık aynı ürün sayılmıyor.
- Milimetreyle yazılan ölçüler ("600x300 mm") santimetreye çevriliyor. Karşılaştırma tablosu bunları artık on kat büyük göstermiyor, aynı ürünün cm ile yazılmış ilanıyla da eşleşiyor.
- Karşılaştırma tablosundaki ondalık ölçüler ve aramada mağazalara giden mililitre "7,5 ml" diye virgülle yazılıyor.
- Liste boşken nedeni yazılıyor. Filtre gizlediyse, bulunanlar ilgisizse ya da mağazalara ulaşılamadıysa "bulunamadı" denmiyor.
- Yanıt vermeyen bir ürün görseli aramanın bitmesini 10 saniyeden fazla bekletmiyor.
- Yazılan aramada modeller mağazalar cevap verdikçe listeleniyor. Bir modelin fiyatlarından "Modellere dön" ile listeye dönülüyor.
- Yarıda kalan arama, panel yeniden açılınca çalışıyormuş gibi görünmüyor. O ana kadar bulunanları gösteriyor.
- Panelde sorgu, süre ve benzerlik yüzdesi satırları gösterilmiyor. Hata mesajları teknik ayrıntı yerine ne yapılacağını yazıyor.
- Ayarlar değiştiği anda kaydediliyor, "Kaydet" düğmesi kalktı.
- Ayarlar'daki "Arka plan ayrıştırma testi" düğmesi kalktı. Çalışan bir kontrolü yarıda kesebiliyordu.
- Sık aranan bir ürünün fiyat geçmişi, 500'den fazla ürün arandığında artık silinmiyor. En uzun süredir aranmayan siliniyor.
- Tanılama kaydı, Trendyol'un sayfaya yazdığı IP adresini ve şehri de siliyor.
- Aynı anda verilen iki eşleşme kararı ya da aynı anda biten iki arama artık birbirinin kaydını silmiyor.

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
