const input      = document.getElementById("anaKlasor");
const kaydetBtn  = document.getElementById("kaydet");
const kaydedildi = document.getElementById("kaydedildi");
const tasiUyari  = document.getElementById("tasi-uyari");
const eskiKlasorEl = document.getElementById("eski-klasor");

let eskiDeger = "";

// Mevcut ayarı yükle
browser.storage.local.get("anaKlasor").then(r => {
  const deger = r.anaKlasor || "UYAP Evraklar";
  input.value = deger;
  eskiDeger   = deger;
});

// Versiyon
browser.runtime.sendMessage({ ask: "version" }).then(r => {
  if (r?.version) document.getElementById("ver").textContent = "v" + r.version;
}).catch(() => {});

// Kaydet
kaydetBtn.addEventListener("click", () => {
  const yeniDeger = input.value.trim() || "UYAP Evraklar";
  input.value = yeniDeger;

  if (yeniDeger !== eskiDeger && eskiDeger) {
    // Klasör adı değişti — taşıma uyarısı göster
    eskiKlasorEl.textContent = eskiDeger;
    tasiUyari.style.display  = "block";
    kaydedildi.style.display = "none";
  } else {
    tasiUyari.style.display  = "none";
    kaydedildi.style.display = "block";
    setTimeout(() => kaydedildi.style.display = "none", 2500);
  }

  browser.storage.local.set({ anaKlasor: yeniDeger });
  eskiDeger = yeniDeger;
});

// Enter ile kaydet
input.addEventListener("keydown", e => {
  if (e.key === "Enter") kaydetBtn.click();
});
document.getElementById("panelGoster").addEventListener("click", () => {
  browser.tabs.query({ active: true, currentWindow: true }).then(tabs => {
    if (tabs[0]?.url?.includes("vatandas.uyap.gov.tr")) {
      browser.tabs.sendMessage(tabs[0].id, { ask: "panelGoster" });
      window.close();
    }
  });
});

// Uyarıyı kapat
document.getElementById("tasi-kapat")?.addEventListener("click", () => {
  tasiUyari.style.display = "none";
  kaydedildi.style.display = "block";
  setTimeout(() => kaydedildi.style.display = "none", 2000);
});
