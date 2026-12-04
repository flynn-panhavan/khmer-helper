/* Stitch spotlight: eases --mx/--my (on <html>) toward the pointer. Safe to load in any skin (harmless in Ember). */
(function () {
  const root = document.documentElement, R = matchMedia("(prefers-reduced-motion: reduce)");
  let x = innerWidth / 2, y = innerHeight * 0.38, tx = x, ty = y, raf = 0;
  const paint = () => { root.style.setProperty("--mx", x.toFixed(1) + "px"); root.style.setProperty("--my", y.toFixed(1) + "px"); };
  const tick = () => { x += (tx - x) * 0.2; y += (ty - y) * 0.2; paint();
    raf = (Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4) ? requestAnimationFrame(tick) : 0; };
  addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY;
    if (R.matches) { x = tx; y = ty; paint(); return; } if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  paint();
})();
