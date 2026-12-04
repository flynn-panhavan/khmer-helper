/* Soft Glass appearance: turns saved settings into <html> attributes. No dependencies, no storage of its own.
   Extension version of the reference appearance.js: the reference saves to localStorage, but the on-page card runs
   inside other people's websites, where localStorage belongs to the website. Khmer Helper keeps these values in
   chrome.storage.local (see core/settings.js) and calls SGAppearance.apply() wherever the look must change.

   SGAppearance.apply(target, settings)  target = <html> (pages) or the shadow host (on-page card); returns the clean values
   SGAppearance.normalize(settings)      fills defaults and drops anything that is not an allowed value
   SGAppearance.KEYS / DEFAULTS / OK     the setting names, defaults and allowed values
   Settings: skin ember|stitch, accent terracotta|blue|lavender|teal, theme auto|light|dark,
             bg (Stitch pattern), bgSize 12 to 64 px, bgStrength soft|normal|bold, bgSpot on|off                       */
(function () {
  const DEFAULTS = { skin: "ember", accent: "terracotta", theme: "auto", bg: "dots", bgSize: 24, bgStrength: "normal", bgSpot: "on" };
  const OK = {
    skin: ["ember", "stitch"],
    accent: ["terracotta", "blue", "lavender", "teal"],
    theme: ["auto", "light", "dark"],
    bg: ["dots", "grid", "rects", "cubes", "hex", "crosses", "lines", "none"],
    bgStrength: ["soft", "normal", "bold"],
    bgSpot: ["on", "off"],
  };
  const SIZE = [12, 64];
  const KEYS = Object.keys(DEFAULTS);

  function normalize(s) {
    s = s || {};
    const out = {};
    for (const k in OK) out[k] = OK[k].includes(s[k]) ? s[k] : DEFAULTS[k];
    const n = Math.round(Number(s.bgSize));
    out.bgSize = Number.isFinite(n) && n >= SIZE[0] && n <= SIZE[1] ? n : DEFAULTS.bgSize;
    return out;
  }

  function apply(target, settings) {
    const s = normalize(settings);
    if (!target) return s;
    if (s.skin === "stitch") target.dataset.skin = "stitch"; else delete target.dataset.skin;   // Ember = no attribute
    target.dataset.accent = s.accent;
    if (s.theme !== "auto") target.dataset.theme = s.theme; else delete target.dataset.theme;    // Auto = follow the system
    target.dataset.bg = s.bg;
    target.dataset.bgStrength = s.bgStrength;
    target.dataset.bgSpot = s.bgSpot;
    target.style.setProperty("--dot-size", s.bgSize + "px");
    return s;
  }

  window.SGAppearance = { KEYS, DEFAULTS, OK, SIZE, normalize, apply };
})();
