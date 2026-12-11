/* Gliding segmented control used by the Glossary filters and the Settings page (.sg-glide in bridge.css).
   SGM.glide(root, onChange)  root holds <button>s; the active one gets .active, --i and --n drive the sliding pill.
   SGM.REDUCED                the prefers-reduced-motion media query */
(function () {
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");
  function glide(root, onChange) {
    const btns = [...root.querySelectorAll("button")];
    root.style.setProperty("--n", btns.length);
    const select = (i) => {
      btns.forEach((b, j) => { b.classList.toggle("active", j === i); b.setAttribute("aria-pressed", String(j === i)); });
      root.style.setProperty("--i", i);
      if (onChange) onChange(i, btns[i]);
    };
    btns.forEach((b, i) => b.addEventListener("click", () => select(i)));
    select(Math.max(0, btns.findIndex((b) => b.classList.contains("active"))));
  }
  window.SGM = { glide, REDUCED };
})();
