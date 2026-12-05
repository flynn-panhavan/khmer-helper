/* Shared settings for every Khmer Helper page: look (skin, accent, theme, background), meaning options and speech speed.
   Stored in chrome.storage.local. Needs design-system/appearance.js loaded first.
   Look keys: skin ember|stitch, accent, theme auto|light|dark, bg, bgSize, bgStrength, bgSpot (see appearance.js). */
window.KH_RATE = 0.85;
window.KH_LANG = 'both';
window.KH_SHOW_EXAMPLE = true;
window.KH_SHOW_CTX = true;
(function () {
  const root = document.documentElement;
  const KEYS = [...SGAppearance.KEYS, 'rate', 'lang', 'showExample', 'showCtx', 'textSize'];
  function apply(s) {
    const look = SGAppearance.apply(root, s);
    /* Mirror for design-system/early.js, so the next page load paints the right look at once.
       Extension pages only: this localStorage belongs to Khmer Helper, not to a website. */
    try { localStorage.setItem('sg-appearance', JSON.stringify(look)); } catch (e) {}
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
