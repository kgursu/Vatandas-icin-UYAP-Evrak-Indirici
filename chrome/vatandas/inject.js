/**
 * Vatandaş için UYAP Evrak İndirici - inject.js
 * Çekirdek mantık: evrak listesini DOM'dan okur, indirir, UI panelini yönetir.
 * Evrak listesini MutationObserver ile izler.
 */


(function () {
  "use strict";

  if (window.__UYAP_INDIR_LOADED__) return;
  window.__UYAP_INDIR_LOADED__ = true;

  const LOG  = (...a) => console.log("[UYAP-İndirici]", ...a);
  const WARN = (...a) => console.warn("[UYAP-İndirici]", ...a);

  // Ayarlar — content script'ten gelecek
  const SETTINGS = { anaKlasor: "UYAP Evraklar" };

  // Content script'ten gelen init ve güncelleme mesajlarını dinle
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (!e.data?.uyapIndir) return;
    if (e.data.ask === "__init__" || e.data.ask === "__settingsUpdate__") {
      const yeni = e.data.settings || {};
      // undefined değerleri atla
      Object.keys(yeni).forEach(k => {
        if (yeni[k] !== undefined && yeni[k] !== null) {
          SETTINGS[k] = yeni[k];
        }
      });
      LOG("Ayarlar güncellendi:", SETTINGS);
    }
    if (e.data.ask === "__panelGoster__") {
      const panel = document.getElementById("uyap-indir-panel");
      if (panel) panel.style.display = "block";
    }
  });
  let _msgId = 0;
  const _pending = {};

  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (!e.data || !e.data.uyapIndir || !e.data.msgId) return;
    const cb = _pending[e.data.msgId];
    if (cb) { delete _pending[e.data.msgId]; cb(e.data); }
  });

  function sendToExtension(ask, params) {
    return new Promise((resolve, reject) => {
      const msgId = ++_msgId;
      _pending[msgId] = (d) => d.error ? reject(new Error(d.error)) : resolve(d.result);
      window.postMessage({ uyapIndir: true, ask, params, msgId }, "*");
    });
  }

  // ─────────────────────────────────────────────
  // YARDIMCILAR
  // ─────────────────────────────────────────────
  function detectExt(buf) {
    const b = new Uint8Array(buf).subarray(0, 8);
    let h = "";
    for (const x of b) h += x.toString(16).padStart(2, "0");
    if (h.startsWith("504b0304"))     return "udf";
    if (h.startsWith("d0cf11e0"))     return "xls";
    if (h.startsWith("89504e47"))     return "png";
    if (h.startsWith("47494638"))     return "gif";
    if (h.startsWith("ffd8ff"))       return "jpg";
    if (h.startsWith("25504446"))     return "pdf";
    if (h.startsWith("3c68746d") ||
        h.startsWith("3c48544d") ||
        h.startsWith("0a3c6874") ||
        h.startsWith("203c6874") ||
        h.startsWith("3c68656164"))   return "html"; // <html veya <head
    if (h.startsWith("3c3f786d"))     return "xml";
    if (h.startsWith("377abcaf271c")) return "7z";
    if (h.startsWith("526172211a"))   return "rar";
    return null;
  }

  async function hataAnaliz(blob) {
    try {
      // Önce magic bytes kontrolü — geçerli dosya formatlarını hemen geçir
      const buf = await blob.slice(0, 8).arrayBuffer();
      const bytes = new Uint8Array(buf);
      let h = "";
      for (const x of bytes) h += x.toString(16).padStart(2, "0");

      if (h.startsWith("25504446") ||  // PDF
          h.startsWith("504b0304") ||  // ZIP/UDF/ODF
          h.startsWith("d0cf11e0") ||  // XLS/DOC
          h.startsWith("89504e47") ||  // PNG
          h.startsWith("ffd8ff")   ||  // JPG
          h.startsWith("47494638") ||  // GIF
          h.startsWith("377abcaf") ||  // 7z
          h.startsWith("526172211a"))  // RAR
        return { hata: false };

      const text = await blob.slice(0, 1024).text();
      if (/nosessionobject/i.test(text))
        return { hata: true, tip: "session", mesaj: "Oturum süresi dolmuş — UYAP'a tekrar giriş yapın" };
      if (/Oturum süreniz dolmuş|session.*expir/i.test(text))
        return { hata: true, tip: "session", mesaj: "Oturum süresi dolmuş — UYAP'a tekrar giriş yapın" };
      if (/Evrak UYAP sistemine yüklenmemiş/i.test(text))
        return { hata: true, tip: "yok", mesaj: "Evrak sistemde yok" };
      if (/Evrak bulunamadı|yetkiniz/i.test(text))
        return { hata: true, tip: "yetki", mesaj: "Evrak bulunamadı veya yetki yok" };
      if (/Hata Oluştu|hata oluştu/i.test(text))
        return { hata: true, tip: "sunucu", mesaj: "Sunucu hatası" };
      if (/<html/i.test(text)) {
        if (/divArea|Font-Family|font-family/i.test(text))
          return { hata: false }; // Geçerli HTML evrak (makbuz vb.)
        if (/Zaman Aşımı|zaman.*aşımı|timeout|Timeout/i.test(text))
          return { hata: true, tip: "session", mesaj: "Oturum süresi dolmuş — UYAP'a tekrar giriş yapın" };
        WARN("HTML yanıt içeriği:", text.slice(0, 300));
        return { hata: true, tip: "html", mesaj: "Beklenmeyen yanıt (HTML)" };
      }
      return { hata: false };
    } catch {
      return { hata: false };
    }
  }

  // Geriye dönük uyumluluk
  async function isHtmlError(blob) {
    return (await hataAnaliz(blob)).hata;
  }

  function sanitize(s) {
    return (s || "").replace(/[/\\:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();
  }

  function getYargiKlasoru(birimAdi) {
    const u = (birimAdi || "").toLocaleUpperCase("tr-TR");
    if (u.includes("DANIŞTAY") || u.includes("DANISTAY")) return "DANIŞTAY DOSYALARI";
    if (u.includes("YARGITAY"))     return "YARGITAY DOSYALARI";
    if (u.includes("ARABULUCULUK")) return "ARABULUCULUK DOSYALARI";
    if (u.includes("CEZA"))         return "CEZA DOSYALARI";
    if (u.includes("HUKUK"))        return "HUKUK DOSYALARI";
    if (u.includes("İCRA") || u.includes("ICRA")) return "İCRA DOSYALARI";
    if (u.includes("BÖLGE ADLİYE") || u.includes("BOLGE ADLIYE")) return "BÖLGE ADLİYE DOSYALARI";
    return "DİĞER DOSYALAR";
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ─────────────────────────────────────────────
  // EVRAK LİSTESİ — DOM'DAN OKU
  // ─────────────────────────────────────────────
  function evraklariDomdenOku() {
    // Önce bilinen container'ları dene
    const container = document.querySelector("#dosya_evrak_bilgileri_result") ||
                      document.querySelector("#dosya_evrak_bilgileri_tab") ||
                      document;
    const spanlar = container.querySelectorAll("span.file[evrak_id]");
    if (spanlar.length === 0) return null;

    // dosyaId'yi window.dosya_bilgileri'nden al — en güvenilir kaynak
    const dosyaId = parseInt(window.dosya_bilgileri?.dosyaId) || 0;

    const evraklar = [];
    spanlar.forEach((span) => {
      const e = {
        evrakId:    parseInt(span.getAttribute("evrak_id")),
        dosyaId:    dosyaId,
        anaEvrakId: span.getAttribute("ana_evrak_id") ? parseInt(span.getAttribute("ana_evrak_id")) : null,
        turu:       "Evrak",
        ekMi:       false,
        onayTarihi: new Date()
      };

      // data-original-title jQuery tooltip tarafından doldurulur (title'ın yerini alır)
      const titleStr = span.getAttribute("data-original-title") || span.getAttribute("title") || "";
      if (titleStr) {
        const satirlar = titleStr.replaceAll("</div>", "\n").replace(/<[^>]+>/g, "").split("\n").map(s => s.trim()).filter(Boolean);
        // Satır yapısı: 0=BirimEvrakNo, 1=OnayTarihi, 2=GonderenYer, 3=GonderenDosyaNo,
        //               4=GonderenSayi, 5=SistemeGonderildigiTarih, 6=Aciklama, 7=Turu, 8=Tipi
        const getTur = () => {
          const turSatir = satirlar.find(s => s.startsWith("Türü:"));
          return turSatir ? turSatir.split(":").slice(1).join(":").trim() : "Evrak";
        };
        const getTarih = () => {
          const tarihSatir = satirlar.find(s => s.startsWith("Evrakın Onaylandığı Tarih"));
          if (!tarihSatir) return null;
          const tarihStr = tarihSatir.split(":").slice(1).join(":").trim();
          // Ayraç nokta veya slash olabilir, saat bileşeni varsa yok say
          const m = tarihStr.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
          if (!m) return null;
          const d = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
          return isNaN(d) ? null : d;
        };
        e.turu = getTur();
        e.onayTarihi = getTarih() || new Date();
        e.ekMi = false;
      } else {
        e.ekMi = true;
        e.turu = "Ek";
      }

      if (!isNaN(e.evrakId)) evraklar.push(e);
    });

    // Ek evraklara ana evrak tarihini aktar
    evraklar.forEach(e => {
      if (e.ekMi && e.anaEvrakId) {
        const ana = evraklar.find(a => a.evrakId === e.anaEvrakId);
        if (ana) e.onayTarihi = ana.onayTarihi;
      }
    });

    // Duplicate evrakId'leri temizle — aynı evrak birden fazla span'da olabilir
    const gorulmusIdler = new Set();
    const benzersiz = evraklar.filter(e => {
      if (gorulmusIdler.has(e.evrakId)) return false;
      gorulmusIdler.add(e.evrakId);
      return true;
    });

    // Tanı: tarih dağılımı
    try {
      const gecerli = benzersiz.filter(e => e.onayTarihi instanceof Date && !isNaN(e.onayTarihi));
      const bugun = new Date(); bugun.setHours(0,0,0,0);
      const bugunSayisi = gecerli.filter(e => e.onayTarihi.getTime() === bugun.getTime()).length;
      const zamanlar = gecerli.map(e => e.onayTarihi.getTime()).sort((a,b)=>a-b);
      LOG("Tarih tanısı:",
        `toplam=${benzersiz.length}`,
        `gecerli=${gecerli.length}`,
        `gecersiz/eksik=${benzersiz.length - gecerli.length}`,
        `bugune_atanmis=${bugunSayisi}`,
        zamanlar.length ? `enEski=${new Date(zamanlar[0]).toLocaleDateString("tr-TR")}` : "",
        zamanlar.length ? `enYeni=${new Date(zamanlar[zamanlar.length-1]).toLocaleDateString("tr-TR")}` : "");
    } catch (err) { WARN("Tarih tanısı hatası:", err.message); }

    return benzersiz;
  }

  function getDosyaBilgileri(dosyaId) {
    const db = window.dosya_bilgileri || {};
    const g = (sel) => {
      for (const s of sel.split(",")) {
        const el = document.querySelector(s.trim());
        if (el) return (el.textContent || el.value || "").trim();
      }
      return "";
    };
    const adiSoyadi = g(".adiSoyadi, [id*='adiSoyadi'], .kullanici-adi, .user-name") || "";

    return {
      dosyaId:   parseInt(db.dosyaId) || dosyaId,
      birimAdi:  db.birimAdi  || "UYAP",
      esasNo:    db.esasNo    || "",
      dosyaNo:   db.dosyaNo   || "",
      adiSoyadi: adiSoyadi,
      yargiTuru: getYargiTuru(db.birimAdi)
    };
  }

  function buildDownloadList(evraklar, meta) {
    const yer   = getYargiKlasoru(meta.birimAdi);
    const dosya = sanitize(
      meta.birimAdi +
      (meta.esasNo  ? " " + meta.esasNo.replace(/\//g, "-")  : "") +
      (meta.dosyaNo ? " " + meta.dosyaNo.replace(/\//g, "-") : "")
    );

    let sayac = 0;
    return evraklar.map(e => {
      sayac++;
      const tarih = (e.onayTarihi instanceof Date && !isNaN(e.onayTarihi))
        ? e.onayTarihi.toLocaleDateString("tr-TR") : new Date().toLocaleDateString("tr-TR");
      const tur = sanitize(e.turu || "Evrak").replace(/\//g, "_");

      // filenameBase'i closure ile hesapla — indirme anında SETTINGS'den okur
      const _sayac = sayac;
      const getFilename = () => {
        const anaKlasor = sanitize(SETTINGS.anaKlasor || "UYAP Evraklar");
        const no = String(_sayac).padStart(5, "0");
        return e.ekMi
          ? `${anaKlasor}/${yer}/${dosya}/${no} - EK (${tur})`
          : `${anaKlasor}/${yer}/${dosya}/${no} - ${tur} (${tarih})`;
      };

      return {
        evrakId:      e.evrakId,
        dosyaId:      e.dosyaId,
        get filenameBase() { return getFilename(); },
        label:        `${tur} (${tarih})`,
        ekMi:         e.ekMi,
        onayTarihi:   e.onayTarihi
      };
    });
  }

  // ─────────────────────────────────────────────
  // DURUM (localStorage)
  // ─────────────────────────────────────────────
  function durumKey(dosyaId) {
    return `uyap_indir_durum_${dosyaId}`;
  }

  function durumYukle(dosyaId) {
    try { return JSON.parse(localStorage.getItem(durumKey(dosyaId))) || null; } catch { return null; }
  }
  function durumKaydet(d) {
    try {
      if (d === null) return; // null ile silme artık dosyaId gerektirir
      localStorage.setItem(durumKey(d.dosyaId), JSON.stringify(d));
    } catch {}
  }
  function durumSil(dosyaId) {
    try { localStorage.removeItem(durumKey(dosyaId)); } catch {}
  }

  // ─────────────────────────────────────────────
  // SESSION PING — indirme sırasında session'ı canlı tut
  // ─────────────────────────────────────────────
  const SessionPing = {
    _timer: null,
    _interval: 4 * 60 * 1000, // 4 dakikada bir

    baslat() {
      this.durdur();
      this._timer = setInterval(() => this._ping(), this._interval);
      LOG("Session ping başlatıldı (4dk)");
    },

    durdur() {
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
    },

    _ping() {
      // Sayfanın zaten yaptığı hafif bir istek — evrak türü sorgulama
      // Mevcut dosyaId yoksa ping atma
      const dosyaId = window.dosya_bilgileri?.dosyaId;
      if (!dosyaId) return;
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/main/jsp/vatandas/dosya_evrak_turu_brd.ajx", true);
      xhr.setRequestHeader("Content-type", "application/x-www-form-urlencoded");
      xhr.timeout = 10000;
      xhr.onload = () => LOG("Session ping OK:", xhr.status);
      xhr.onerror = () => WARN("Session ping başarısız");
      xhr.send(`evrakId=0&dosyaId=${dosyaId}`);
    }
  };
  const DOWNLOAD_URL = "/main/jsp/vatandas/download_document_brd.uyap";
  const MAX_RETRY    = 8;

  // yargiTuru'yu birimAdi'ne göre belirle
  function getYargiTuru(birimAdi) {
    const u = (birimAdi || "").toLocaleUpperCase("tr-TR");
    if (u.includes("DANIŞTAY") || u.includes("DANISTAY")) return "2";
    if (u.includes("YARGITAY"))  return "3";
    if (u.includes("BÖLGE ADLİYE") || u.includes("BOLGE ADLIYE")) return "6";
    return "1";
  }

  const Motor = {
    calisiyor: false, duraklatildi: false, interval: 300,

    fetchEvrak(evrakId, dosyaId, yargiTuru, onProgress) {
      return new Promise((resolve, reject) => {
        const url = `${DOWNLOAD_URL}?evrakId=${evrakId}&dosyaId=${dosyaId}&yargiTuru=${yargiTuru}`;
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.responseType = "blob";
        let takip = null;
        const resetTakip = () => {
          clearTimeout(takip);
          takip = setTimeout(() => { WARN("30s timeout"); xhr.abort(); }, 30000);
        };
        xhr.onprogress = (e) => { resetTakip(); onProgress && onProgress(e.loaded); };
        xhr.onload  = () => { clearTimeout(takip); resolve(xhr); };
        xhr.onerror = () => { clearTimeout(takip); reject(new Error("XHR hata")); };
        xhr.onabort = () => { clearTimeout(takip); reject(new Error("XHR iptal")); };
        resetTakip();
        setTimeout(() => xhr.send(), this.interval);
      });
    },

    async kaydet(blob, xhr, filenameBase) {
      let ext = null;
      try {
        const cd = xhr.getResponseHeader("content-disposition") || "";
        const m = cd.match(/\.(\w+)["']?\s*$/);
        if (m) ext = m[1].toLowerCase();
      } catch {}

      if (!ext) {
        const buf = await blob.arrayBuffer();
        ext = detectExt(buf);
      }

      const filename = filenameBase + (ext ? `.${ext}` : "");
      const mimeType = blob.type || "application/octet-stream";

      // Blob'u base64'e çevir — background'a göndermek için
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload  = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      return { result: await sendToExtension("downloadFile", { base64, mimeType, filename }), ext };
    },

    async baslat(liste, meta, sadeceBunlar) {
      // sadeceBunlar: seçim ekranından gelen evrakId seti (Set) — null ise tümü
      if (this.calisiyor && !this.duraklatildi) return;

      // Duraklat sonrası tekrar basılınca — durumu oku, seçim ekranı göster
      if (this.duraklatildi && !sadeceBunlar) {
        const mevcut = durumYukle(meta.dosyaId);
        if (mevcut && mevcut.dosyaId === meta.dosyaId) {
          const devam = await UI.confirm(
            `Tamamlanmamış indirme var.<br><br>` +
            `<b>${mevcut.tamamlanan}/${mevcut.toplam}</b> evrak indirilmişti` +
            (mevcut.basarisizlar?.length ? `, <span style="color:#c62828">${mevcut.basarisizlar.length} başarısız</span>` : "") +
            `.<br><br>Kaldığı yerden devam etmek ister misiniz?`
          );
          if (devam) {
            this.duraklatildi = false;
            this.calisiyor = false;
            const basarisizIdler  = new Set((mevcut.basarisizlar || []).map(e => e.evrakId));
            const indirilmemisler = new Set(liste.slice(mevcut.tamamlanan).map(e => e.evrakId));
            const seciliIdler     = new Set([...basarisizIdler, ...indirilmemisler]);
            UI.ozetGoster(liste, (mevcut.basarisizlar || []), seciliIdler);
            return;
          }
          // "Baştan Başla" — durumu koru, sadece bayrağı sıfırla
          this.duraklatildi = false;
          this.calisiyor = false;
        }
        this.duraklatildi = false;
        this.calisiyor = false;
        return;
      }

      this.calisiyor = true; this.duraklatildi = false; this.interval = 300;
      this.basarisizlar = [];
      this.htmlEvraklar = new Set(); // HTML formatında inen evrakların indexleri
      SessionPing.baslat(); // Session canlı tut

      // Durum kaydetme yardımcısı — seçim modunda seçili listeyi de saklar
      const kaydetDurum = (tamamlanan) => durumKaydet({
        dosyaId:      meta.dosyaId,
        toplam:       liste.length,
        tamamlanan,
        basarisizlar: this.basarisizlar,
        secili:       sadeceBunlar ? [...sadeceBunlar] : null,
        zaman:        Date.now()
      });

      // İlk başlatma — önceki tamamlanmamış kayıt var mı?
      let startIdx = 0;
      if (!sadeceBunlar) {
        const mevcut = durumYukle(meta.dosyaId);
        if (mevcut && mevcut.dosyaId === meta.dosyaId) {
          const seciliMod   = !!(mevcut.secili && mevcut.secili.length);
          const seciliSet   = seciliMod ? new Set(mevcut.secili) : null;
          const basarisizIdler = new Set((mevcut.basarisizlar || []).map(e => e.evrakId));

          // Henüz denenmemiş (indirilmemiş) evraklar
          let kalanIdler = liste.slice(mevcut.tamamlanan).map(e => e.evrakId);
          if (seciliMod) kalanIdler = kalanIdler.filter(id => seciliSet.has(id));

          // Kalan yok, sadece başarısızlar var — direkt özet ekranı göster
          if (kalanIdler.length === 0 && basarisizIdler.size > 0) {
            this.calisiyor = false;
            UI.ozetGoster(liste, mevcut.basarisizlar, new Set(basarisizIdler));
            return;
          }
          // Kalan da başarısız da yok — temiz, normal başlat
          if (kalanIdler.length === 0 && basarisizIdler.size === 0) {
            durumSil(meta.dosyaId);
          } else {
            const toplamGoster  = seciliMod ? mevcut.secili.length : mevcut.toplam;
            const yapilanGoster = toplamGoster - kalanIdler.length;
            const devam = await UI.confirm(
              `Tamamlanmamış indirme var.<br><br>` +
              (seciliMod ? `(Seçimli indirme) ` : ``) +
              `<b>${yapilanGoster}/${toplamGoster}</b> evrak işlenmişti` +
              (mevcut.basarisizlar?.length ? `, <span style="color:#c62828">${mevcut.basarisizlar.length} başarısız</span>` : "") +
              `.<br><br>Kaldığı yerden devam etmek ister misiniz?`
            );
            if (devam) {
              this.calisiyor = false;
              const seciliIdler = new Set([...basarisizIdler, ...kalanIdler]);
              UI.ozetGoster(liste, (mevcut.basarisizlar || []), seciliIdler);
              return;
            } else {
              durumSil(meta.dosyaId); // Baştan başla — temizle
            }
          }
        }
      }

      kaydetDurum(startIdx);

      const ilerlemeToplam = sadeceBunlar ? sadeceBunlar.size : liste.length;
      let secilenSayac = 0, oncekiI = -1;

      let retry = 0, i = startIdx;
      while (i < liste.length) {
        if (this.duraklatildi) {
          kaydetDurum(i);
          break;
        }
        const evrak = liste[i];

        // sadeceBunlar modunda: listede yoksa atla
        if (sadeceBunlar && !sadeceBunlar.has(evrak.evrakId)) {
          i++; continue;
        }

        // Yeni evraka geçtiyse sayacı artır (retry'da artırma)
        if (i !== oncekiI) { secilenSayac++; oncekiI = i; }

        UI.setText(`İndiriliyor: ${evrak.label}`);
        UI.setAlt(`${secilenSayac} / ${ilerlemeToplam}`);
        UI.setProgress(secilenSayac - 1, ilerlemeToplam);

        try {
          const xhr = await this.fetchEvrak(evrak.evrakId, evrak.dosyaId, meta.yargiTuru,
            (loaded) => UI.setAlt(`${secilenSayac}/${ilerlemeToplam} — ${(loaded / 1048576).toFixed(2)} MB`));

          const analiz = await hataAnaliz(xhr.response);
          if (analiz.hata) {
            WARN(`Evrak ${evrak.evrakId}: ${analiz.mesaj}`);

            // Session hatası — duraksın
            if (analiz.tip === "session") {
              Motor.duraklat();
              SessionPing.durdur();
              kaydetDurum(i);
              UI.setText("⚠ Oturum süresi dolmuş!");
              UI.setAlt("UYAP'a tekrar giriş yapın, sonra devam edin");
              UI.sessionUyarisi();
              this.calisiyor = false;
              return;
            }

            // Sistemde yok veya yetki yok — retry yapma, direkt atla
            if (analiz.tip === "yok" || analiz.tip === "yetki") {
              this.basarisizlar.push({ ...evrak, hataMesaji: analiz.mesaj });
              retry = 0; i++; continue;
            }

            if (retry < MAX_RETRY) {
              retry++; this.interval = Math.min(this.interval + 200, 2000);
              UI.setText(`⚠ ${analiz.mesaj} — ${retry}. deneme`);
              await sleep(this.interval); continue;
            } else {
              WARN("Max retry — atlanıyor:", analiz.mesaj);
              this.basarisizlar.push({ ...evrak, hataMesaji: analiz.mesaj });
              retry = 0; this.interval = Math.max(this.interval - 100, 300); i++; continue;
            }
          }

          const kaydetSonuc = await this.kaydet(xhr.response, xhr, evrak.filenameBase);
          if (kaydetSonuc.ext === "html") this.htmlEvraklar.add(evrak.evrakId);
          retry = 0; this.interval = Math.max(this.interval - 100, 300);
          kaydetDurum(i + 1);
          i++;
        } catch (err) {
          WARN(`Evrak ${evrak.evrakId}:`, err.message);
          if (retry < MAX_RETRY) { retry++; this.interval = Math.min(this.interval + 200, 2000); await sleep(this.interval); continue; }
          else {
            this.basarisizlar.push({ ...evrak, hataMesaji: err.message || "Bağlantı hatası" });
            retry = 0; i++;
          }
        }
        await sleep(50);
      }

      if (!this.duraklatildi) {
        // Başarısızlar varsa storage'a kaydet, yoksa temizle
        if (this.basarisizlar.length > 0) {
          kaydetDurum(liste.length);
        } else {
          durumSil(meta.dosyaId);
        }
        const basarisizSayisi = this.basarisizlar.length;
        const basariliSayisi  = liste.length - startIdx - basarisizSayisi;
        if (sadeceBunlar) {
          // Seçim modunda sadece seçilenleri say
          const toplamSecilen = sadeceBunlar.size;
          UI.setText(`✅ ${toplamSecilen - basarisizSayisi} indirildi${basarisizSayisi > 0 ? `, ❌ ${basarisizSayisi} başarısız` : ""}`);
        } else {
          UI.setText(`✅ ${basariliSayisi} indirildi${basarisizSayisi > 0 ? `, ❌ ${basarisizSayisi} başarısız` : ""}`);
        }
        UI.setAlt("");
        UI.setProgress(liste.length, liste.length);

        // Özet/seçim ekranını göster
        if (!this.duraklatildi) {
          setTimeout(() => UI.ozetGoster(liste, this.basarisizlar, null, this.htmlEvraklar), 800);
        }
      }
      this.calisiyor = false;
      SessionPing.durdur();
    },

    duraklat() { this.duraklatildi = true; }
  };

  // ─────────────────────────────────────────────
  // ARAYÜZ
  // ─────────────────────────────────────────────
  const UI = {
    _evraklar: null, _meta: null, _confirmResolve: null,

    confirm(html) {
      return new Promise(resolve => {
        this._confirmResolve = resolve;
        const ov = document.getElementById("uyap-indir-overlay");
        const ms = document.getElementById("uyap-indir-confirm-mesaj");
        if (!ov || !ms) { resolve(false); return; }
        ms.innerHTML = html; ov.style.display = "flex";
      });
    },
    _confirmCevap(c) {
      const ov = document.getElementById("uyap-indir-overlay");
      if (ov) ov.style.display = "none";
      if (this._confirmResolve) { this._confirmResolve(c); this._confirmResolve = null; }
    },
    setText(t) { const el = document.getElementById("uyap-indir-durum-ana"); if (el) el.textContent = t; },
    setAlt(t)  { const el = document.getElementById("uyap-indir-durum-alt"); if (el) el.textContent = t; },
    setProgress(done, total) {
      const bar = document.getElementById("uyap-indir-progress-bar");
      if (!bar) return;
      const p = total > 0 ? Math.round(done / total * 100) : 0;
      bar.style.width = p + "%"; bar.textContent = p + "%";
    },

    sessionUyarisi() {
      // Mevcut overlay varsa kaldır
      const eski = document.getElementById("uyap-session-uyari");
      if (eski) eski.remove();

      const overlay = document.createElement("div");
      overlay.id = "uyap-session-uyari";
      overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;" +
        "background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;";
      overlay.innerHTML = `
        <div style="background:#fff;border-radius:12px;width:380px;padding:28px 32px;
                    box-shadow:0 8px 40px rgba(0,0,0,.3);
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;text-align:center;">
          <div style="font-size:40px;margin-bottom:12px;">⚠️</div>
          <div style="font-size:16px;font-weight:700;color:#c62828;margin-bottom:8px;">
            Oturum Süresi Doldu
          </div>
          <div style="font-size:13px;color:#555;line-height:1.6;margin-bottom:20px;">
            UYAP oturumunuz sona erdi. Lütfen sayfayı yenileyerek tekrar giriş yapın.<br><br>
            İndirme durumu kaydedildi — giriş yaptıktan sonra <b>Devam Et</b> ile kaldığı yerden devam edebilirsiniz.
          </div>
          <button id="uyap-session-yenile"
            style="width:100%;padding:10px;background:#1565c0;color:#fff;border:none;
                   border-radius:7px;font-size:14px;font-weight:600;cursor:pointer;">
            🔄 Sayfayı Yenile
          </button>
        </div>`;
      document.body.appendChild(overlay);
      overlay.querySelector("#uyap-session-yenile").onclick = () => location.reload();
    },

    ozetGoster(liste, basarisizlar, varsayilanSecili, htmlEvraklar, secimOncesi, tarihDegeri) {
      LOG("ozetGoster çağrıldı — liste:", liste.length, "basarisizlar:", basarisizlar.length, "varsayilanSecili:", varsayilanSecili?.size);
      const htmlIdler = htmlEvraklar || new Set();
      // Mevcut overlay'i kaldır, yeni özet overlay'i oluştur
      const eskiOzet = document.getElementById("uyap-indir-ozet");
      if (eskiOzet) eskiOzet.remove();

      const basarisizIdler = new Set(basarisizlar.map(e => e.evrakId));
      // varsayilanSecili verilmişse onu kullan, yoksa sadece başarısızlar işaretli
      const seciliBaslangic = varsayilanSecili || basarisizIdler;

      const overlay = document.createElement("div");
      overlay.id = "uyap-indir-ozet";
      overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;" +
        "background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;" +
        "pointer-events:auto;";

      const basarili  = liste.length - basarisizlar.length - (varsayilanSecili ? (varsayilanSecili.size - basarisizlar.length) : 0);
      const basarisiz = basarisizlar.length;
      // Gerçek indirilmiş sayısı: tüm liste - başarısız - indirilmemiş (varsayilanSecili'de olanlar)
      const indirilmisSayisi = varsayilanSecili
        ? liste.length - varsayilanSecili.size  // seçilmeyenler = indirilmiş
        : liste.length - basarisizlar.length;    // indirme bitti: tüm liste - başarısız

      // Liste satırları
      const satirlar = liste.map((e, idx) => {
        const sayi     = String(idx + 1).padStart(5, "0");
        const checked  = seciliBaslangic.has(e.evrakId) ? "checked" : "";
        let renk, simge;
        if (secimOncesi) {
          // Henüz indirme yok: seçili = turuncu bekliyor, seçili değil = nötr
          renk  = seciliBaslangic.has(e.evrakId) ? "#e65100" : "#bbb";
          simge = seciliBaslangic.has(e.evrakId) ? "⏳" : "○";
        } else {
          renk  = basarisizIdler.has(e.evrakId) ? "#c62828" : seciliBaslangic.has(e.evrakId) ? "#e65100" : "#2e7d32";
          simge = basarisizIdler.has(e.evrakId) ? "❌" : seciliBaslangic.has(e.evrakId) ? "⏳" : "✅";
        }
        return `<label style="display:flex;align-items:center;gap:8px;padding:5px 0;
                              border-bottom:1px solid #f0f0f0;cursor:pointer;font-size:12px;">
          <input type="checkbox" data-evrak-id="${e.evrakId}" data-idx="${idx}" ${checked}
            style="width:15px;height:15px;cursor:pointer;flex-shrink:0;">
          <span style="color:${renk};flex-shrink:0;">${simge}</span>
          <span style="color:#aaa;flex-shrink:0;min-width:32px;text-align:right;">${sayi}.</span>
          <span style="color:#333;line-height:1.3;">${e.label}${e.hataMesaji ? ` <span style="color:#999;font-size:11px;">(${e.hataMesaji})</span>` : ""}${htmlIdler.has(e.evrakId) ? ` <span style="color:#1565c0;font-size:11px;">(HTML Belge)</span>` : ""}</span>
        </label>`;
      }).join("");

      const ilkSeciliSayisi = seciliBaslangic.size;

      overlay.innerHTML = `
        <div id="uyap-ozet-dialog" style="background:#fff;border-radius:12px;width:420px;min-width:320px;
                    min-height:300px;height:70vh;
                    display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.3);
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
                    overflow:hidden;position:relative;pointer-events:auto;">
          
          <div style="background:#1565c0;color:#fff;padding:14px 18px;display:flex;
                      align-items:center;justify-content:space-between;flex-shrink:0;">
            <span style="font-weight:700;font-size:14px;">İndirme Özeti</span>
            <button id="uyap-ozet-kapat"
              style="background:transparent;border:none;cursor:pointer;color:#fff;font-size:18px;line-height:1;">✕</button>
          </div>

          <div style="padding:12px 18px;border-bottom:1px solid #eee;flex-shrink:0;
                      display:flex;gap:16px;font-size:13px;flex-wrap:wrap;">
            ${secimOncesi
              ? `<span style="color:#555;font-weight:600;">📋 ${liste.length} evrak</span>`
              : `<span style="color:#2e7d32;font-weight:600;">✅ ${indirilmisSayisi} indirildi</span>
                 ${basarisiz > 0 ? `<span style="color:#c62828;font-weight:600;">❌ ${basarisiz} başarısız</span>` : ""}`}
            <span style="color:#1565c0;font-weight:600;margin-left:auto;">☑ <span id="uyap-ozet-secili-sayisi">${ilkSeciliSayisi}</span> seçili</span>
          </div>

          <div style="padding:10px 18px;border-bottom:1px solid #eee;flex-shrink:0;
                      display:flex;gap:12px;font-size:12px;align-items:center;">
            <span style="color:#666;">Seçim:</span>
            <button id="uyap-ozet-tumunu-sec"
              style="border:none;background:#e3f2fd;color:#1565c0;padding:3px 10px;
                     border-radius:4px;cursor:pointer;font-size:12px;">Tümü</button>
            <button id="uyap-ozet-hicbirini-sec"
              style="border:none;background:#f5f5f5;color:#555;padding:3px 10px;
                     border-radius:4px;cursor:pointer;font-size:12px;">Hiçbiri</button>
            <button id="uyap-ozet-basarisizlari-sec"
              style="border:none;background:#fce4ec;color:#c62828;padding:3px 10px;
                     border-radius:4px;cursor:pointer;font-size:12px;">Sadece Başarısızlar</button>
          </div>

          <div style="padding:8px 18px;border-bottom:1px solid #eee;flex-shrink:0;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="uyap-ozet-filtre" type="text" placeholder="Ara veya aralık seç (örn: 4604-7055)"
                style="flex:1;padding:6px 10px;border:1px solid #ddd;border-radius:6px;
                       font-size:12px;box-sizing:border-box;">
              <button id="uyap-ozet-aralik-sec" title="Numarayı veya aralığı işaretle"
                style="border:none;background:#e3f2fd;color:#1565c0;padding:6px 12px;
                       border-radius:6px;cursor:pointer;font-size:12px;white-space:nowrap;">Seç</button>
            </div>
            <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:#666;">
              <label style="white-space:nowrap;">Tarihten sonra seç:</label>
              <input type="date" id="uyap-ozet-tarih"
                style="flex:1;padding:4px 6px;border:1px solid #ddd;border-radius:4px;font-size:11px;">
              <button id="uyap-ozet-tarih-uygula"
                style="border:none;background:#e3f2fd;color:#1565c0;padding:4px 10px;
                       border-radius:4px;cursor:pointer;font-size:11px;white-space:nowrap;">Uygula</button>
            </div>
          </div>

          <div style="overflow-y:auto;padding:8px 18px;flex:1;" id="uyap-ozet-liste">
            ${satirlar}
          </div>

          <div style="padding:14px 18px;border-top:1px solid #eee;flex-shrink:0;display:flex;gap:10px;">
            <button id="uyap-ozet-indir"
              style="flex:1;padding:9px;background:#1565c0;color:#fff;border:none;
                     border-radius:7px;font-size:13px;font-weight:600;cursor:pointer;">
              ⬇ Seçilileri İndir
            </button>
            <button id="uyap-ozet-kapat2"
              style="padding:9px 16px;background:#f5f5f5;color:#555;border:1px solid #ddd;
                     border-radius:7px;font-size:13px;cursor:pointer;">
              Kapat
            </button>
          </div>

          <!-- Resize tutamacı -->
          <div id="uyap-ozet-resize"
            style="position:absolute;bottom:0;right:0;width:18px;height:18px;cursor:se-resize;
                   background:linear-gradient(135deg, transparent 50%, #ccc 50%);border-radius:0 0 12px 0;">
          </div>
        </div>`;

      document.body.appendChild(overlay);

      // Focus trap — arka plan elementlerini geçici devre dışı bırak
      const arkaPlanElementleri = [];
      document.querySelectorAll('a, button, input, select, textarea, [tabindex]').forEach(el => {
        if (!overlay.contains(el)) {
          arkaPlanElementleri.push({ el, tabindex: el.getAttribute("tabindex") });
          el.setAttribute("tabindex", "-1");
        }
      });
      // Klavye eventlerini yakala — UYAP sayfasının handler'larını engelle
      const klavyeYakala = (e) => {
        if (!overlay.isConnected) return;
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      document.addEventListener("keydown",  klavyeYakala, true);
      document.addEventListener("keyup",    klavyeYakala, true);
      document.addEventListener("keypress", klavyeYakala, true);

      // Focus trap — UYAP'ın modal div'ini inert yap
      const uyapModal = document.getElementById("dosya_goruntule_modal");
      if (uyapModal) uyapModal.setAttribute("inert", "");

      const focusTrapTemizle = () => {
        arkaPlanElementleri.forEach(({ el, tabindex }) => {
          if (tabindex === null) el.removeAttribute("tabindex");
          else el.setAttribute("tabindex", tabindex);
        });
        if (uyapModal) uyapModal.removeAttribute("inert");
        document.removeEventListener("keydown",  klavyeYakala, true);
        document.removeEventListener("keyup",    klavyeYakala, true);
        document.removeEventListener("keypress", klavyeYakala, true);
      };

      // Seçili sayacını güncelle
      const seciliSayisiEl = overlay.querySelector("#uyap-ozet-secili-sayisi");
      const seciliGuncelle = () => {
        const n = overlay.querySelectorAll("input[type=checkbox]:checked").length;
        if (seciliSayisiEl) seciliSayisiEl.textContent = n;
      };
      overlay.querySelector("div[style*='overflow-y:auto']").addEventListener("change", seciliGuncelle);

      // Filtre
      const filtreInput = overlay.querySelector("#uyap-ozet-filtre");
      filtreInput.setAttribute("tabindex", "1");
      setTimeout(() => filtreInput.focus(), 100);

      filtreInput.addEventListener("input", () => {
        const aramaMetni = filtreInput.value.toLowerCase().trim();
        const aralikMi = /^\d+\s*-\s*\d+$/.test(aramaMetni);
        overlay.querySelectorAll("#uyap-ozet-liste label").forEach(label => {
          // Aralık girişinde satırları gizleme (Seç butonu için)
          if (!aramaMetni || aralikMi) { label.style.display = ""; return; }
          label.style.display = label.textContent.toLowerCase().includes(aramaMetni) ? "" : "none";
        });
      });
      filtreInput.addEventListener("click",    e => e.stopPropagation());
      filtreInput.addEventListener("mousedown",e => { e.stopPropagation(); filtreInput.focus(); });

      // Aralık/numara seç — "4604-7055" veya tek numara "4604"
      overlay.querySelector("#uyap-ozet-aralik-sec").onclick = () => {
        const ham = filtreInput.value.trim();
        if (!ham) return;
        let bas, son;
        const aralik = ham.match(/^(\d+)\s*-\s*(\d+)$/);
        if (aralik) {
          bas = parseInt(aralik[1], 10);
          son = parseInt(aralik[2], 10);
          if (bas > son) { const t = bas; bas = son; son = t; }
        } else if (/^\d+$/.test(ham)) {
          bas = son = parseInt(ham, 10);
        } else {
          return; // sayı/aralık değilse bir şey yapma
        }
        // İlgili numaralı evrakları mevcut seçime ekle (numara = idx + 1)
        overlay.querySelectorAll("input[type=checkbox]").forEach(cb => {
          const no = parseInt(cb.dataset.idx, 10) + 1;
          if (no >= bas && no <= son) cb.checked = true;
        });
        seciliGuncelle();
      };

      // Tarih ile seçim
      const tarihInput = overlay.querySelector("#uyap-ozet-tarih");
      if (tarihDegeri) tarihInput.value = tarihDegeri;
      tarihInput.addEventListener("click",     e => e.stopPropagation());
      tarihInput.addEventListener("mousedown", e => e.stopPropagation());
      overlay.querySelector("#uyap-ozet-tarih-uygula").onclick = () => {
        if (!tarihInput.value) return;
        const esik = new Date(tarihInput.value);
        esik.setHours(0, 0, 0, 0);
        const tarihliIdler = new Set(
          liste
            .filter(e => e.onayTarihi instanceof Date && !isNaN(e.onayTarihi) && e.onayTarihi >= esik)
            .map(e => e.evrakId)
        );
        overlay.querySelectorAll("input[type=checkbox]").forEach(cb => {
          cb.checked = tarihliIdler.has(parseInt(cb.dataset.evrakId));
        });
        seciliGuncelle();
      };

      // Tümünü seç
      overlay.querySelector("#uyap-ozet-tumunu-sec").onclick = () => {
        overlay.querySelectorAll("input[type=checkbox]").forEach(cb => cb.checked = true);
        seciliGuncelle();
      };
      // Hiçbirini seç
      overlay.querySelector("#uyap-ozet-hicbirini-sec").onclick = () => {
        overlay.querySelectorAll("input[type=checkbox]").forEach(cb => cb.checked = false);
        seciliGuncelle();
      };
      // Sadece başarısızlar
      overlay.querySelector("#uyap-ozet-basarisizlari-sec").onclick = () => {
        overlay.querySelectorAll("input[type=checkbox]").forEach(cb => {
          cb.checked = seciliBaslangic.has(parseInt(cb.dataset.evrakId));
        });
        seciliGuncelle();
      };

      // Kapat
      const kapat = () => { focusTrapTemizle(); overlay.remove(); };
      overlay.querySelector("#uyap-ozet-kapat").onclick  = kapat;
      overlay.querySelector("#uyap-ozet-kapat2").onclick = kapat;

      // Sürükle-bırak
      const dialog = overlay.querySelector("#uyap-ozet-dialog");
      const ozetHeader = overlay.querySelector("div[style*='background:#1565c0']");
      if (dialog && ozetHeader) {
        ozetHeader.style.cursor = "move";
        let sur = false, bx, by, bl, bt;
        ozetHeader.addEventListener("mousedown", (e) => {
          if (e.target.id === "uyap-ozet-kapat") return;
          sur = true;
          bx = e.clientX; by = e.clientY;
          const r = dialog.getBoundingClientRect();
          bl = r.left; bt = r.top;
          overlay.style.alignItems    = "flex-start";
          overlay.style.justifyContent = "flex-start";
          dialog.style.position = "absolute";
          dialog.style.left = bl + "px";
          dialog.style.top  = bt + "px";
          e.preventDefault();
        });
        document.addEventListener("mousemove", (e) => {
          if (!sur) return;
          let nl = bl + (e.clientX - bx);
          let nt = bt + (e.clientY - by);
          nl = Math.max(0, Math.min(window.innerWidth  - dialog.offsetWidth,  nl));
          nt = Math.max(0, Math.min(window.innerHeight - dialog.offsetHeight, nt));
          dialog.style.left = nl + "px";
          dialog.style.top  = nt + "px";
        });
        document.addEventListener("mouseup", () => { sur = false; });
      }

      // Manuel resize — sağ alt köşe tutamacı
      const resizeHandle = overlay.querySelector("#uyap-ozet-resize");
      if (resizeHandle && dialog) {
        let resizing = false, rx, ry, rw, rh;
        resizeHandle.addEventListener("mousedown", (e) => {
          resizing = true;
          rx = e.clientX; ry = e.clientY;
          rw = dialog.offsetWidth;
          rh = dialog.offsetHeight;
          e.preventDefault(); e.stopPropagation();
        });
        document.addEventListener("mousemove", (e) => {
          if (!resizing) return;
          const nw = Math.max(320, rw + (e.clientX - rx));
          const nh = Math.max(300, rh + (e.clientY - ry));
          dialog.style.width  = nw + "px";
          dialog.style.height = nh + "px";
        });
        document.addEventListener("mouseup", () => { resizing = false; });
      }

      // Seçilileri indir
      overlay.querySelector("#uyap-ozet-indir").onclick = () => {
        const seciliIdler = new Set();
        overlay.querySelectorAll("input[type=checkbox]:checked").forEach(cb => {
          seciliIdler.add(parseInt(cb.dataset.evrakId));
        });
        if (seciliIdler.size === 0) return;
        focusTrapTemizle();
        overlay.remove();

        // Paneli sıfırla
        const btn = document.getElementById("uyap-indir-tumu");
        const dur = document.getElementById("uyap-indir-duraklat");
        const prg = document.getElementById("uyap-indir-progress");
        if (btn) { btn.disabled = true; btn.textContent = "⬇ İndiriliyor…"; }
        if (dur) dur.style.display = "inline-block";
        if (prg) prg.style.display = "block";

        Motor.baslat(liste, this._meta, seciliIdler).then(() => {
          if (btn) { btn.disabled = false; btn.textContent = "⬇ Tümünü İndir"; }
          if (dur) dur.style.display = "none";
        });
      };
    },

    evraklarHazir(evraklar, meta) {
      this._evraklar = evraklar; this._meta = meta;
      const bilgi   = document.getElementById("uyap-indir-bilgi");
      const butonlar = document.getElementById("uyap-indir-butonlar");
      if (bilgi) bilgi.textContent = `${evraklar.length} evrak bulundu.`;
      if (butonlar) butonlar.style.display = "flex";
    },

    inject() {
      if (document.getElementById("uyap-indir-panel")) return;

      const overlay = document.createElement("div");
      overlay.id = "uyap-indir-overlay";
      overlay.style.cssText = "display:none;position:fixed;inset:0;z-index:2147483646;" +
        "background:rgba(0,0,0,.55);align-items:center;justify-content:center;";
      overlay.innerHTML = `
        <div style="background:#fff;border-radius:10px;padding:28px 32px;max-width:420px;
                    box-shadow:0 8px 32px rgba(0,0,0,.3);font-family:sans-serif;line-height:1.6;">
          <div id="uyap-indir-confirm-mesaj" style="margin-bottom:20px;font-size:14px;"></div>
          <div style="display:flex;gap:12px;justify-content:flex-end;">
            <button id="uyap-indir-confirm-hayir"
              style="padding:8px 20px;border:1px solid #ccc;border-radius:6px;cursor:pointer;background:#f5f5f5;font-size:13px;">
              Baştan Başla</button>
            <button id="uyap-indir-confirm-evet"
              style="padding:8px 20px;border:none;border-radius:6px;cursor:pointer;
                     background:#1565c0;color:#fff;font-size:13px;font-weight:600;">
              Devam Et</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      overlay.querySelector("#uyap-indir-confirm-evet").onclick  = () => this._confirmCevap(true);
      overlay.querySelector("#uyap-indir-confirm-hayir").onclick = () => this._confirmCevap(false);

      const panel = document.createElement("div");
      panel.id = "uyap-indir-panel";
      panel.style.cssText = "position:fixed;bottom:24px;right:24px;z-index:2147483645;width:300px;" +
        "background:#fff;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,.18);" +
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;" +
        "overflow:hidden;border:1px solid #e0e0e0;";
      panel.innerHTML = `
        <div style="background:#1565c0;color:#fff;padding:10px 14px;display:flex;
                    align-items:center;justify-content:space-between;">
          <span style="font-weight:700;font-size:12px;">⚖ Vatandaş için UYAP Evrak İndirici</span>
          <button id="uyap-indir-kapat"
            style="background:transparent;border:none;cursor:pointer;color:#fff;font-size:16px;">✕</button>
        </div>
        <div style="padding:14px;">
          <div id="uyap-indir-bilgi" style="font-size:12px;color:#555;margin-bottom:8px;">
            Evrak listesi bekleniyor…
          </div>
          <div id="uyap-indir-progress" style="display:none;margin-bottom:10px;">
            <div id="uyap-indir-durum-ana" style="font-size:12px;margin-bottom:4px;"></div>
            <div style="background:#e0e0e0;border-radius:4px;height:16px;overflow:hidden;">
              <div id="uyap-indir-progress-bar"
                style="height:100%;background:#1565c0;width:0%;transition:width .3s;
                       font-size:10px;color:#fff;text-align:center;line-height:16px;">0%</div>
            </div>
            <div id="uyap-indir-durum-alt" style="font-size:11px;color:#888;margin-top:4px;text-align:right;"></div>
          </div>
          <div id="uyap-indir-butonlar" style="display:none;flex-direction:column;gap:8px;">
            <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:#666;">
              <label style="white-space:nowrap;">Şu tarihten sonra:</label>
              <input type="date" id="uyap-indir-tarih"
                style="flex:1;padding:4px 6px;border:1px solid #ddd;border-radius:4px;font-size:11px;">
              <button id="uyap-indir-tarih-uygula" title="Filtreyi uygula"
                style="border:none;background:#e3f2fd;color:#1565c0;padding:4px 10px;
                       border-radius:4px;cursor:pointer;font-size:11px;white-space:nowrap;">Uygula</button>
              <button id="uyap-indir-tarih-temizle" title="Temizle"
                style="border:none;background:#f5f5f5;color:#888;padding:4px 8px;
                       border-radius:4px;cursor:pointer;font-size:11px;">✕</button>
            </div>
            <div style="display:flex;gap:8px;">
              <button id="uyap-indir-tumu"
                style="flex:1;padding:8px 0;border:none;border-radius:6px;
                       background:#1565c0;color:#fff;font-size:13px;font-weight:600;cursor:pointer;">
                ⬇ Tümünü İndir</button>
              <button id="uyap-indir-duraklat"
                style="display:none;padding:8px 12px;border:1px solid #ccc;border-radius:6px;
                       background:#fff;font-size:12px;cursor:pointer;">⏸ Duraklat</button>
            </div>
          </div>
        </div>`;
      document.body.appendChild(panel);

      panel.querySelector("#uyap-indir-kapat").onclick = () => panel.style.display = "none";
      panel.querySelector("#uyap-indir-tumu").onclick = async () => {
        if (!this._evraklar || Motor.calisiyor) return;
        const btn = panel.querySelector("#uyap-indir-tumu");
        const dur = panel.querySelector("#uyap-indir-duraklat");
        const prg = document.getElementById("uyap-indir-progress");

        // Tarih filtresi varsa: doğrudan indirme yerine seçim ekranını aç
        const tarihInput = panel.querySelector("#uyap-indir-tarih");
        if (tarihInput && tarihInput.value) {
          const esik = new Date(tarihInput.value);
          esik.setHours(0, 0, 0, 0);
          const seciliIdler = new Set(
            this._evraklar
              .filter(e => e.onayTarihi instanceof Date && !isNaN(e.onayTarihi) && e.onayTarihi >= esik)
              .map(e => e.evrakId)
          );
          if (seciliIdler.size === 0) {
            this.setText("⚠ Seçili tarihten sonra evrak yok");
            return;
          }
          const liste = buildDownloadList(this._evraklar, this._meta);
          this.ozetGoster(liste, [], seciliIdler, null, true, tarihInput.value);
          return;
        }

        btn.disabled = true; btn.textContent = "⬇ İndiriliyor…";
        dur.style.display = "inline-block"; prg.style.display = "block";
        await Motor.baslat(this._evraklar, this._meta, null);
        btn.disabled = false; btn.textContent = "⬇ Tümünü İndir";
        dur.style.display = "none";
      };

      panel.querySelector("#uyap-indir-tarih-temizle").onclick = () => {
        const t = panel.querySelector("#uyap-indir-tarih");
        if (t) t.value = "";
        const b = panel.querySelector("#uyap-indir-tumu");
        if (b && !Motor.calisiyor) b.textContent = "⬇ Tümünü İndir";
        const bilgi = document.getElementById("uyap-indir-bilgi");
        if (bilgi && this._evraklar) bilgi.textContent = `${this._evraklar.length} evrak bulundu.`;
      };

      // Uygula — seçilen sayıyı panelde göster
      panel.querySelector("#uyap-indir-tarih-uygula").onclick = () => {
        if (!this._evraklar || Motor.calisiyor) return;
        const t = panel.querySelector("#uyap-indir-tarih");
        const bilgi = document.getElementById("uyap-indir-bilgi");
        const b = panel.querySelector("#uyap-indir-tumu");
        if (!t || !t.value) {
          if (bilgi) bilgi.textContent = `${this._evraklar.length} evrak bulundu.`;
          if (b && !Motor.calisiyor) b.textContent = "⬇ Tümünü İndir";
          return;
        }
        const esik = new Date(t.value);
        esik.setHours(0, 0, 0, 0);
        const secili = this._evraklar.filter(
          e => e.onayTarihi instanceof Date && !isNaN(e.onayTarihi) && e.onayTarihi >= esik
        );
        const gun = esik.toLocaleDateString("tr-TR");
        if (bilgi) bilgi.textContent = `📅 ${gun} ve sonrası: ${secili.length} evrak seçili`;
        if (b && !Motor.calisiyor) b.textContent = `📅 Seçilenleri İncele (${secili.length})`;
      };

      // Tarih değişince buton yazısını güncelle
      panel.querySelector("#uyap-indir-tarih").addEventListener("change", () => {
        const t = panel.querySelector("#uyap-indir-tarih");
        const b = panel.querySelector("#uyap-indir-tumu");
        if (!b || Motor.calisiyor) return;
        b.textContent = (t && t.value) ? "📅 Tarihe Göre Seç" : "⬇ Tümünü İndir";
      });

      // Tarih kutusu focus koruması — UYAP modal'ı focus çalmasın
      const tarihKutu = panel.querySelector("#uyap-indir-tarih");
      const uyapModalGecici = () => document.getElementById("dosya_goruntule_modal");
      tarihKutu.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        const m = uyapModalGecici();
        if (m) m.setAttribute("inert", "");
        tarihKutu.focus();
      });
      tarihKutu.addEventListener("focus", () => {
        const m = uyapModalGecici();
        if (m) m.setAttribute("inert", "");
      });
      tarihKutu.addEventListener("blur", () => {
        const m = uyapModalGecici();
        if (m) m.removeAttribute("inert");
      });
      panel.querySelector("#uyap-indir-duraklat").onclick = () => {
        Motor.duraklat();
        panel.querySelector("#uyap-indir-duraklat").style.display = "none";
        this.setText("⏸ Duraklatıldı");
      };

      // Sürükle-bırak
      const header = panel.querySelector("div[style*='background:#1565c0']");
      if (header) header.style.cursor = "move";

      let surukleniyor = false, basX, basY, baslangicLeft, baslangicTop;

      header.addEventListener("mousedown", (e) => {
        if (e.target.id === "uyap-indir-kapat") return;
        surukleniyor = true;
        basX = e.clientX;
        basY = e.clientY;
        const rect = panel.getBoundingClientRect();
        baslangicLeft = rect.left;
        baslangicTop  = rect.top;
        // bottom/right'tan left/top'a geç
        panel.style.right  = "auto";
        panel.style.bottom = "auto";
        panel.style.left   = baslangicLeft + "px";
        panel.style.top    = baslangicTop  + "px";
        e.preventDefault();
      });

      document.addEventListener("mousemove", (e) => {
        if (!surukleniyor) return;
        const dx = e.clientX - basX;
        const dy = e.clientY - basY;
        let yeniLeft = baslangicLeft + dx;
        let yeniTop  = baslangicTop  + dy;
        // Ekran dışına çıkmasın
        yeniLeft = Math.max(0, Math.min(window.innerWidth  - panel.offsetWidth,  yeniLeft));
        yeniTop  = Math.max(0, Math.min(window.innerHeight - panel.offsetHeight, yeniTop));
        panel.style.left = yeniLeft + "px";
        panel.style.top  = yeniTop  + "px";
      });

      document.addEventListener("mouseup", () => { surukleniyor = false; });
    }
  };

  // ─────────────────────────────────────────────
  // MutationObserver — #browser DOM'u izle
  // ─────────────────────────────────────────────
  let _sonEvrakSayisi = 0;
  let _beklemeSayaci  = null;

  function evraklariKontrolEt() {
    const evraklar = evraklariDomdenOku();
    if (!evraklar || evraklar.length === 0) return;
    if (evraklar.length === _sonEvrakSayisi) return; // değişmedi

    _sonEvrakSayisi = evraklar.length;
    LOG(`${evraklar.length} evrak DOM'da tespit edildi`);
    LOG("İlk 3 evrak:", evraklar.slice(0,3).map(e => `${e.evrakId} | ${e.turu} | ${e.onayTarihi?.toLocaleDateString("tr-TR")} | ek:${e.ekMi}`));

    const dosyaId = evraklar[0]?.dosyaId || 0;
    const meta    = getDosyaBilgileri(dosyaId);
    const liste   = buildDownloadList(evraklar, meta);
    UI.evraklarHazir(liste, meta);
  }

  function izlemeyeBasla() {
    // #dosya_evrak_bilgileri_result'u izle — evrak listesi sekmesi açılınca dolacak
    const izleHedef = () => {
      const hedef = document.querySelector("#dosya_evrak_bilgileri_result") ||
                    document.querySelector("#dosya_evrak_bilgileri_tab") ||
                    document.body;
      const observer = new MutationObserver(() => {
        clearTimeout(_beklemeSayaci);
        _beklemeSayaci = setTimeout(evraklariKontrolEt, 800);
      });
      observer.observe(hedef, { childList: true, subtree: true });
      LOG("MutationObserver başlatıldı —", hedef.id || "body");
      // Hemen bir kez kontrol et (zaten yüklüyse yakala)
      evraklariKontrolEt();
    };

    // #dosya_evrak_bilgileri_result henüz DOM'da yoksa bekle
    if (document.querySelector("#dosya_evrak_bilgileri_result")) {
      izleHedef();
    } else {
      // Body'yi izle, hedef div gelince geç
      const bodyObserver = new MutationObserver(() => {
        if (document.querySelector("#dosya_evrak_bilgileri_result") ||
            document.querySelector("#dosya_evrak_bilgileri_tab")) {
          bodyObserver.disconnect();
          izleHedef();
        }
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
      LOG("Hedef bekleniyor — body izleniyor");
    }
  }

  // ─────────────────────────────────────────────
  // BAŞLAT
  // ─────────────────────────────────────────────
  UI.inject();

  // DOM hazır olunca izlemeye başla
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", izlemeyeBasla);
  } else {
    izlemeyeBasla();
  }

  LOG("inject.js yüklendi (MutationObserver modu)");

})();
