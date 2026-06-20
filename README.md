# Vatandaş için UYAP Evrak İndirici

UYAP Vatandaş portalından ([vatandas.uyap.gov.tr](https://vatandas.uyap.gov.tr)) bir dosyaya ait evrakları toplu indiren tarayıcı eklentisi. Firefox (MV2) ve Chrome/Opera/Edge (MV3) için ayrı paketler içerir.

## Özellikler

- Bir dosyadaki tüm evrakları tek tıkla indirme
- Kaldığı yerden devam etme (her dosya için ayrı durum kaydı)
- Akıllı dosya adlandırma ve klasör yapısı: `Ana Klasör / Yargı Türü / Mahkeme + Dosya No / 00001 - Evrak Türü (Tarih)`
- 5 basamaklı sıfır dolgulu sıra numarası (`00001`), 10.000+ evrakta sıralama bozulmaz
- İndirme sonrası özet/seçim ekranı: başarısızları ve eksikleri işaretleyip yeniden indirme
- Numara/isim ile filtreleme ve tarihe göre seçim
- Oturum süresi dolduğunda otomatik durdurma ve uyarı; indirme sırasında oturum canlı tutma (ping)
- Hata analizi: "Evrak sistemde yok", "Yetki yok", "Sunucu hatası", "Zaman Aşımı" ayrımı
- HTML formatındaki evrakların (makbuzlar) ayrı etiketlenmesi
- Danıştay, Yargıtay, Bölge Adliye dosyaları için ayrı yargı türü ve klasör

## Kurulum

### Chrome / Opera / Edge
1. [Releases](../../releases) bölümünden `uyap-indir-chrome.zip` indirip çıkarın
2. `chrome://extensions` > "Geliştirici modu" > "Paketlenmemiş öğe yükle"
3. Çıkardığınız klasörü seçin

### Firefox
1. `uyap-indir-firefox.zip` indirin
2. `about:debugging` > "Bu Firefox" > "Geçici Eklenti Yükle" ile zip'i seçin

Kalıcı kurulum için [addons.mozilla.org](https://addons.mozilla.org) imzası gerekir.

## Kullanım

1. UYAP Vatandaş portalında bir dosya açın, evrak listesi yüklensin
2. Sağ alttaki panelden "Tümünü İndir" deyin
3. Belirli bir tarihten sonraki evrakları indirmek için tarih seçip "Uygula", ardından "Seçilenleri İncele" deyin
4. İndirme bitince özet ekranı açılır; başarısız veya eksik evrakları işaretleyip "Seçilileri İndir" ile tekrar indirebilirsiniz

Klasör adını eklenti ikonuna tıklayıp açılan ayar penceresinden değiştirebilirsiniz. Dosyalar şu yapıda kaydedilir:

```
Ana Klasör / Yargı Türü / Mahkeme + Dosya No / 00001 - Evrak Türü (Tarih)
```

## Gizlilik

Eklenti hiçbir veri toplamaz veya üçüncü taraflara iletmez. Ayrıntı için [PRIVACY.md](PRIVACY.md).

## Depo Yapısı

```
firefox/   Manifest V2 paketi
chrome/    Manifest V3 paketi (browser-shim.js ile browser.* -> chrome.* köprüsü)
```

`chrome/vatandas/inject.js` ve `chrome/vatandas/content.js`, Firefox sürümüyle birebir aynıdır; fark yalnızca manifest ve background katmanındadır. Ayrıntılı mimari için [GELISTIRME.md](GELISTIRME.md).

## Sürüm Yayınlama

`v*` formatında bir tag push edildiğinde GitHub Actions her iki paketi otomatik oluşturur ve release'e ekler. Tag'de tire varsa (`v1.1.0-beta.1`) release pre-release olarak işaretlenir; tiresiz tag (`v1.1.0`) stabil sürümdür.

## Lisans

MIT
