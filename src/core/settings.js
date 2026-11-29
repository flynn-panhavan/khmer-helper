/* Shared settings: theme, accent and speech speed. Applies to every Khmer Helper page.
   Stored in chrome.storage.local as { theme: auto|light|dark, accent, rate }. */
window.KH_RATE = 0.85;
window.KH_LANG = 'both';
window.KH_SHOW_EXAMPLE = true;
window.KH_SHOW_CTX = true;
(function () {
  const root = document.documentElement;
  const KEYS = ['theme', 'accent', 'rate', 'lang', 'showExample', 'showCtx'];
  function apply(s) {
    if (s.accent) root.dataset.accent = s.accent;
    if (s.theme && s.theme !== 'auto') root.dataset.theme = s.theme; else delete root.dataset.theme;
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
