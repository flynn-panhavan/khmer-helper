/* Soft Glass appearance for Khmer Helper: turns saved settings into <html> attributes. No storage of its own.
   The reference soft-glass.js keeps the look in localStorage, but the on-page card runs inside other people's websites,
   where localStorage belongs to the website. Khmer Helper keeps these values in chrome.storage.local (core/settings.js)
   and calls SGAppearance.apply() wherever the look must change.

   SGAppearance.apply(target, settings)  target = <html> (pages) or the shadow host (on-page card); returns the clean values
   SGAppearance.normalize(settings)      fills defaults and drops anything that is not an allowed value
   SGAppearance.KEYS / DEFAULTS / OK     the setting names, defaults and allowed values
   Settings: accent teal|terracotta|blue|lavender, theme auto|light|dark, motion full|calm.
   On extension pages the change also goes through SGS.appearance.set(), so the kit (soft-glass.js) and its localStorage copy
   stay in step with what early.js painted. */
(function () {
  const DEFAULTS = { accent: "teal", theme: "auto", motion: "full" };
  const OK = {
    accent: ["teal", "terracotta", "blue", "lavender"],
    theme: ["auto", "light", "dark"],
    motion: ["full", "calm"],
  };
  const KEYS = Object.keys(DEFAULTS);

  function normalize(s) {
    s = s || {};
    const out = {};
    for (const k in OK) out[k] = OK[k].includes(s[k]) ? s[k] : DEFAULTS[k];
    return out;
  }

  function apply(target, settings) {
    const s = normalize(settings);
    if (!target) return s;
    if (target === document.documentElement && window.SGS && SGS.appearance) {
      SGS.appearance.set({ theme: s.theme === "auto" ? "system" : s.theme, accent: s.accent, motion: s.motion });
      return s;
    }
    target.dataset.accent = s.accent;
    target.dataset.motion = s.motion;
    if (s.theme !== "auto") target.dataset.theme = s.theme; else delete target.dataset.theme;   // Auto = follow the system
    return s;
  }

  window.SGAppearance = { KEYS, DEFAULTS, OK, normalize, apply };
})();
