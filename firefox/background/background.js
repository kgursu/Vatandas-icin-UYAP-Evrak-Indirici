/**
 * Vatandaş için UYAP Evrak İndirici - Background Script
 * Firefox WebExtension - Manifest V2
 *
 * Görevleri:
 *  1. Content script'ten gelen "downloadFile" mesajlarını alıp
 *     browser.downloads.download() ile diske yazar
 *  2. İndirme durumunu (başarı/hata) content script'e geri bildirir
 *  3. UYAP domain'ine automaticDownloads izni verir (Chrome'da vardı, Firefox'ta gerek yok)
 */

"use strict";

browser.runtime.onMessage.addListener((request, sender, sendResponse) => {

  if (request.ask === "downloadFile") {
    const { base64, mimeType, filename } = request.params;

    // base64'ü Blob'a çevir, sonra object URL oluştur (bu sefer extension scope'unda)
    const byteChars = atob(base64);
    const byteArr = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArr[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteArr], { type: mimeType || "application/octet-stream" });
    const url  = URL.createObjectURL(blob);

    browser.downloads.download({
      url,
      filename,
      saveAs: false,
      conflictAction: "overwrite"
    }).then(downloadId => {
      function onChanged(delta) {
        if (delta.id !== downloadId) return;
        if (!delta.state) return;
        const state = delta.state.current;
        if (state === "complete" || state === "interrupted") {
          browser.downloads.onChanged.removeListener(onChanged);
          URL.revokeObjectURL(url);
          sendResponse({ success: state === "complete", downloadId });
        }
      }
      browser.downloads.onChanged.addListener(onChanged);
    }).catch(err => {
      URL.revokeObjectURL(url);
      sendResponse({ success: false, error: err.message });
    });

    return true;
  }

  if (request.ask === "getSetting") {
    browser.storage.local.get(request.key).then(r => {
      sendResponse({ value: r[request.key] || null });
    });
    return true;
  }

  if (request.ask === "version") {
    sendResponse({ version: browser.runtime.getManifest().version });
    return false;
  }
});
