## Sürüm 1.0.1

### Yeni özellikler
- Özet ekranında arama kutusuna aralık yazıp ("4604-7055") yanındaki "Seç" butonuyla o aralıktaki evrakları toplu işaretleme
- Tek numara da yazılabilir ("4604"), o evrak işaretlenir; aralık seçimi mevcut seçime eklenir

### Düzeltmeler
- Tarihe göre (seçimli) indirme sırasında oturum/sunucu hatasıyla kesilince, devam ederken seçim korunuyor ve kaldığı noktadan sürüyor (önceden tüm listeden devam etmeye çalışıyordu)

## Kurulum

**Chrome / Opera / Edge:**
1. `uyap-indir-chrome.zip` dosyasını indirip bir klasöre çıkarın
2. `chrome://extensions` adresine gidin, "Geliştirici modu"nu açın
3. "Paketlenmemiş öğe yükle" ile çıkardığınız klasörü seçin

**Firefox:**
`uyap-indir-firefox.zip` imzasız olduğu için normal Firefox'ta kalıcı kurulamaz. Geçici yükleme için `about:debugging` > "Bu Firefox" > "Geçici Eklenti Yükle" ile zip'i seçin. Kalıcı kurulum [addons.mozilla.org](https://addons.mozilla.org) imzası gerektirir.

## Kullanım

1. UYAP Vatandaş portalında bir dosya açın
2. Sağ alttaki panelden "Tümünü İndir" deyin
3. İndirme bittiğinde özet ekranından eksikleri seçip tekrar indirebilirsiniz
