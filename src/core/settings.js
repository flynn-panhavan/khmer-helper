/* Shared settings for every Khmer Helper page: look (accent, mode, motion), meaning options and speech speed.
   Stored in chrome.storage.local. Needs soft-glass/soft-glass.js and design-system/appearance.js loaded first.
   Look keys: accent teal|terracotta|blue|lavender, theme auto|light|dark, motion full|calm (see appearance.js). */
window.KH_RATE = 0.85;
window.KH_LANG = 'both';
window.KH_SHOW_EXAMPLE = true;
window.KH_SHOW_CTX = true;
(function () {
  const root = document.documentElement;
  const KEYS = [...SGAppearance.KEYS, 'rate', 'lang', 'showExample', 'showCtx', 'textSize'];
  function apply(s) {
    /* SGAppearance.apply also lets soft-glass.js save the look in this page's localStorage, which design-system/early.js
       reads on the next load, so the right look is painted at once. Extension pages only: this localStorage belongs to Khmer Helper. */
    SGAppearance.apply(root, s);
    if (s.textSize && s.textSize !== 'normal') root.dataset.textSize = s.textSize; else delete root.dataset.textSize;   // scales result text, see render.js
    window.KH_LANG = s.lang || 'both';
    window.KH_SHOW_EXAMPLE = s.showExample !== false;
    window.KH_SHOW_CTX = s.showCtx !== false;
    if (s.rate) window.KH_RATE = Number(s.rate) || 0.85;
    window.dispatchEvent(new Event('kh-settings'));   // pages redraw after the new values are in place
  }
  try {
    chrome.storage.local.get(KEYS).then(apply);
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && KEYS.some((k) => ch[k])) chrome.storage.local.get(KEYS).then(apply);
    });
  } catch (e) {}
})();
