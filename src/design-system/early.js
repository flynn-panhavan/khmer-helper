/* Runs first in <head> of the side panel and the full page, before any stylesheet, so the saved look is there from the first paint.
   chrome.storage is asynchronous, so soft-glass.js (through SGAppearance.apply) keeps a copy of the look in this origin's own
   localStorage (extension pages only: it is private to Khmer Helper) and this file reads that copy synchronously.
   External file on purpose: Manifest V3 does not allow inline scripts. */
try {
  var a = JSON.parse(localStorage.getItem("soft-glass.appearance") || "{}"), r = document.documentElement;
  if (/^(teal|terracotta|blue|lavender)$/.test(a.accent)) r.dataset.accent = a.accent;
  if (a.theme === "light" || a.theme === "dark") r.dataset.theme = a.theme;
  if (a.motion === "calm") r.dataset.motion = "calm";
} catch (e) {}
