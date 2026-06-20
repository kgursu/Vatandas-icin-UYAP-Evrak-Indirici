# Geliştirme Notları

## Mimari

```
firefox/                    Manifest V2 paketi
chrome/                     Manifest V3 paketi
└── browser-shim.js         browser.* -> chrome.* köprüsü (content + popup + SW)

ortak dosyalar (iki pakette birebir aynı):
  vatandas/inject.js        Tüm çekirdek mantık (sayfa scope'unda çalışır)
  vatandas/content.js       Köprü: inject.js'i enjekte eder, mesajları iletir
  vatandas/style.css        Panel CSS
  popup/popup.html, popup.js  Klasör adı ayarı + panel göster
  style/img/icons/          16/48/128 px ikonlar

pakete özel:
  manifest.json             MV2 (background.scripts) / MV3 (service_worker)
  background/background.js   İndirme katmanı
```

### Neden inject.js sayfa scope'unda çalışıyor

Evrak listesi ve dosya meta bilgisi `window.dosya_bilgileri` global değişkeninde ve DOM'da tutuluyor. Content script izole dünyada çalıştığı için bu değişkene erişemez. `content.js` bir `<script>` etiketiyle `inject.js`'i sayfa scope'una enjekte eder; ikisi `window.postMessage` ile haberleşir.

### İndirme akışı

```
inject.js evrakları DOM'dan okur (span.file[evrak_id], data-original-title)
    -> evrakId'ye göre tekilleştirir
    -> buildDownloadList() dosya adı + klasör yapısını üretir
    -> Motor.baslat()
         her evrak: XHR ile blob indir -> hataAnaliz() -> base64 -> content.js -> background
         retry (max 8), adaptif aralık (300-2000ms)
         her başarılı indirmede durumKaydet() (localStorage, dosyaId bazlı)
```

### Background farkı (MV2 vs MV3)

Firefox MV2 background kalıcı sayfadır, `URL.createObjectURL` ile blob URL üretip `downloads.download`'a verir. Chrome MV3 service worker'da `createObjectURL` yoktur; bu yüzden Chrome background base64 içeriği doğrudan `data:` URL olarak indirir.

### Kaldığı yerden devam

Durum her dosya için ayrı anahtarda tutulur: `uyap_indir_durum_<dosyaId>`. İçerik: `{ dosyaId, toplam, tamamlanan, basarisizlar[], zaman }`. Farklı dosyalar arasında geçişte her birinin durumu korunur.

### UYAP'a özgü çözülen sorunlar

- `dosya_goruntule_modal` div'i focus çalıyor; overlay açılınca `inert` atılır, kapanınca kaldırılır
- Danıştay dosyalarında container `#dosya_evrak_bilgileri_tab`, `yargiTuru=2`
- Oturum bitince `nosessionobject` veya "Zaman Aşımı" sayfası döner; ikisi de session hatası sayılır
- HTML formatlı evraklar (makbuzlar) `divArea` / `Font-Family` ile gerçek hata sayfasından ayrılır

## Test (geliştirici modu)

**Firefox/Waterfox:** `about:debugging` > "Bu Firefox" > "Geçici Eklenti Yükle" > `firefox/manifest.json`

**Chrome/Opera/Edge:** `chrome://extensions` > "Geliştirici modu" > "Paketlenmemiş öğe yükle" > `chrome/` klasörü

## Sürüm yayınlama

`v*` tag push edilince `.github/workflows/release.yml` her iki paketi zip'ler ve release'e ekler. Tag'de tire varsa (`v1.1.0-beta.1`) pre-release işaretlenir.
