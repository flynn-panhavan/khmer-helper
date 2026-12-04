/* Runs first in <head> of the side panel and the full page, before any stylesheet, so the saved look is there from the first paint.
   chrome.storage is asynchronous, so core/settings.js also mirrors the values into this origin's own localStorage
   (extension pages only: it is private to Khmer Helper) and this file reads that mirror synchronously.
   External file on purpose: Manifest V3 does not allow inline scripts. */
try {
  var a = JSON.parse(localStorage.getItem("sg-appearance") || "{}"), r = document.documentElement;
  if (a.skin === "stitch") r.dataset.skin = "stitch";
  if (a.accent) r.dataset.accent = a.accent;
  if (a.theme && a.theme !== "auto") r.dataset.theme = a.theme;
  if (a.bg) r.dataset.bg = a.bg;
  if (a.bgStrength) r.dataset.bgStrength = a.bgStrength;
  if (a.bgSpot) r.dataset.bgSpot = a.bgSpot;
  var n = +a.bgSize; if (n >= 12 && n <= 64) r.style.setProperty("--dot-size", n + "px");
} catch (e) {}
