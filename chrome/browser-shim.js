// Chrome/Opera/Edge için browser.* -> chrome.* köprüsü
// Chrome MV3, chrome.* API'lerinde Promise döndürür; bu yüzden basit atama yeterli.
if (typeof globalThis.browser === "undefined") {
  globalThis.browser = chrome;
}
