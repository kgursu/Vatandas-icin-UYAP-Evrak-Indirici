/**
 * Vatandaş için UYAP Evrak İndirici - Background (Chrome MV3 Service Worker)
 *
 * Firefox sürümünden fark: MV3 service worker'da URL.createObjectURL yok.
 * Bu yüzden base64 içeriği doğrudan data URL olarak downloads API'ye veriyoruz.
 */

"use strict";

if (typeof globalThis.browser === "undefined") {
  globalThis.browser = chrome;
}

browser.runtime.onMessage.addListener((request, sender, sendResponse) => {

  if (request.ask === "downloadFile") {
    const { base64, mimeType, filename } = request.params;
    const dataUrl = `data:${mimeType || "application/octet-stream"};base64,${base64}`;

    browser.downloads.download({
      url: dataUrl,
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
          sendResponse({ success: state === "complete", downloadId });
        }
      }
      browser.downloads.onChanged.addListener(onChanged);
    }).catch(err => {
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
