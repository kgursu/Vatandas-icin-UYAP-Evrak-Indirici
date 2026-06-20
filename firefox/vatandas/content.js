/**
 * Vatandaş için UYAP Evrak İndirici - Content Script
 * Sadece köprü görevi görür:
 *  - inject.js'i sayfa scope'una enjekte eder
 *  - Sayfa ↔ background arası mesajları iletir
 */
"use strict";

const LOG  = (...a) => console.log("[UYAP-İndirici]", ...a);
const WARN = (...a) => console.warn("[UYAP-İndirici]", ...a);

// Background'u uyandır
browser.runtime.sendMessage({ ask: "version" }).catch(() => {});

// Ayarları sayfa scope'una aktar — inject.js okuyabilsin
browser.storage.local.get("anaKlasor").then(r => {
  window.postMessage({
    uyapIndir: true,
    ask: "__init__",
    settings: { anaKlasor: r.anaKlasor || "UYAP Evraklar" }
  }, "*");
});

// Ayar değişince güncelle
browser.storage.onChanged.addListener((changes) => {
  if (changes.anaKlasor) {
    window.postMessage({
      uyapIndir: true,
      ask: "__settingsUpdate__",
      settings: { anaKlasor: changes.anaKlasor.newValue }
    }, "*");
  }
});

// Sayfa scope'undan gelen mesajları background'a ilet
window.addEventListener("message", async (e) => {
  if (e.source !== window) return;
  if (!e.data || !e.data.uyapIndir || e.data.msgId === undefined) return;

  const { ask, params, msgId } = e.data;

  if (ask === "downloadFile") {
    try {
      const response = await browser.runtime.sendMessage({ ask: "downloadFile", params });
      window.postMessage({ uyapIndir: true, msgId, result: response }, "*");
    } catch (err) {
      window.postMessage({ uyapIndir: true, msgId, error: err.message }, "*");
    }
  }

  if (ask === "getSetting") {
    try {
      const result = await browser.storage.local.get(params.key);
      window.postMessage({ uyapIndir: true, msgId, result: { value: result[params.key] || null } }, "*");
    } catch (err) {
      window.postMessage({ uyapIndir: true, msgId, error: err.message }, "*");
    }
  }
});

// Popup'tan gelen panel göster mesajını sayfaya ilet
browser.runtime.onMessage.addListener((request) => {
  if (request.ask === "panelGoster") {
    window.postMessage({ uyapIndir: true, ask: "__panelGoster__" }, "*");
  }
});
const s = document.createElement("script");
s.src = browser.runtime.getURL("vatandas/inject.js");
s.onload = () => { s.remove(); LOG("inject.js enjekte edildi"); };
s.onerror = (e) => WARN("inject.js enjeksiyonu başarısız", e);
(document.head || document.documentElement).appendChild(s);

LOG("Content script yüklendi");
