/* Shared result layout for the side panel and the on-page card.
   KHR.build({ gl, glKm, meanings, example, ctx, lang }) returns the "Meaning" part of a result.
   showExample / showCtx (default true) hide the Example and "On this page" blocks.
   KHR.css is the matching stylesheet (the panel injects it, the on-page card adds it to its shadow root). */
(function () {
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* one language line: a small KM / EN tag, the text, and "Read more" when it is long */
  function line(lang, text) {
    const row = el('div', 'ml ml-' + lang);
    row.append(el('span', 'ml-tag', lang === 'km' ? 'KM' : 'EN'));
    const col = el('div', 'ml-col');
    const p = el('p', 'ml-text', text);
    p.lang = lang;
    col.append(p);
    if (text.length > (lang === 'km' ? 100 : 140)) {
      p.classList.add('clamp');
      const more = el('button', 'ml-more', 'Read more');
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.onclick = () => {
        const clamped = p.classList.toggle('clamp');
        more.textContent = clamped ? 'Read more' : 'Show less';
        more.setAttribute('aria-expanded', String(!clamped));
      };
      col.append(more);
    }
    row.append(col);
    return row;
  }

  function item(it) {
    const row = el('div', 'mi');
    if (it.tag || it.pos) {
      const top = el('div', 'mi-top');
      if (it.tag) top.append(el('span', it.plain ? 'sg-badge' : 'sg-badge accent', it.tag));
      if (it.pos) top.append(el('span', 'sg-chip', it.pos));
      row.append(top);
    }
    if (it.km) row.append(line('km', it.km));
    if (it.en) row.append(line('en', it.en));
    return row;
  }

  function build(o) {
    const wrap = el('div', 'kmeans');
    wrap.dataset.lang = o.lang || 'both';
    if (o.form && o.form.text) {      // Full form / Short form of an abbreviation
      const f = el('div', 'kform');
      f.append(el('span', 'kform-tag', o.form.label), el('span', 'kform-text', o.form.text));
      wrap.append(f);
    }
    /* how to say it: letter by letter for abbreviations (DNS = D N S), in Khmer letters when known */
    const pr = o.gl && o.gl.pron;
    if (pr && (pr.kh || pr.spell)) {
      const p = el('div', 'kform kpron');
      p.append(el('span', 'kform-tag', pr.spell ? 'Say the letters' : 'Say it'));
      if (pr.kh) { const t = el('span', 'kform-text', pr.kh); t.lang = 'km'; p.append(t); }
      if (pr.spell && o.speak) {
        const b = el('button', 'sg-icon-btn kpron-btn'); b.type = 'button';
        b.setAttribute('aria-label', 'Hear the letters ' + pr.spell); b.title = pr.spell;
        b.append(icon('volume-high'));
        b.onclick = () => o.speak(pr.spell, b);
        p.append(b);
      }
      wrap.append(p);
    }
    const items = [];
    if (o.gl) items.push({ tag: 'Tech glossary · ' + (o.gl.cat || 'Tech'), km: o.glKm, en: o.gl.en });
    // a word that is also in the tech glossary may mean something else in everyday English (port, host, window...)
    for (const m of o.meanings || []) items.push({ pos: m.pos, km: m.km, en: m.def, tag: o.gl ? 'Everyday English' : '', plain: !!o.gl });

    if (items.length) {
      wrap.append(el('div', 'kcap', 'Meaning · អត្ថន័យ'));
      items.slice(0, 2).forEach((it) => wrap.append(item(it)));
      const rest = items.slice(2);
      if (rest.length) {
        const box = el('div', 'kmore-box');
        box.hidden = true;
        rest.forEach((it) => box.append(item(it)));
        const t = el('button', 'sg-btn ghost sm kmore', 'Show ' + rest.length + ' more ' + (rest.length === 1 ? 'meaning' : 'meanings'));
        t.type = 'button';
        t.setAttribute('aria-expanded', 'false');
        t.onclick = () => {
          box.hidden = !box.hidden;
          t.textContent = box.hidden ? 'Show ' + rest.length + ' more ' + (rest.length === 1 ? 'meaning' : 'meanings') : 'Show fewer meanings';
          t.setAttribute('aria-expanded', String(!box.hidden));
        };
        wrap.append(box, t);
      }
    }
    if (o.example && o.showExample !== false) {
      const ex = el('div', 'kex kex-pair');
      ex.append(line('en', o.example));
      if (o.exampleKm) ex.append(line('km', o.exampleKm));
      wrap.append(el('div', 'kcap', 'Example · ឧទាហរណ៍'), ex);
    }
    if (o.ctx && o.showCtx !== false) wrap.append(el('div', 'kcap', 'On this page'), el('div', 'kex', o.ctx));
    return wrap;
  }

  /* Khmer needs normal letter spacing and tall lines; the theme's tight tracking squashes it */
  const css = `
  .hero{margin-top:10px;padding:10px 14px 8px;border-radius:12px;background:var(--accent-soft);border:1px solid rgba(var(--accent-rgb),.22)}
  .hero-cap{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--accent-text)}
  .hero .km{margin:2px 0 0;font-size:26px;line-height:1.65;letter-spacing:0;font-weight:700;color:var(--accent-text)}
  /* long selections (a sentence or paragraph): small, clamped source text so the translation stays in view */
  .long .word{font-size:13px;font-weight:500;line-height:1.55;letter-spacing:0;color:var(--muted);cursor:pointer;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
  .long .word.open{display:block;-webkit-line-clamp:unset}
  .long .hero .km{font-size:18px;line-height:1.75;font-weight:600}
  .kmeans{margin-top:4px}
  .kform{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 10px;margin:12px 0 0;padding:9px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border)}
  .kform-tag{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
  .kform-text{font-size:15px;font-weight:700;line-height:1.4;letter-spacing:0;color:var(--text);overflow-wrap:anywhere}
  .kcap{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:16px 0 2px}
  .mi{display:flex;flex-direction:column;gap:8px;padding:12px 0}
  .mi + .mi,.kmore-box .mi{border-top:1px solid var(--border)}
  .kmore-box .mi:first-child{border-top:1px solid var(--border)}
  .mi-top{display:flex;gap:6px;flex-wrap:wrap}
  .ml{display:grid;grid-template-columns:26px 1fr;gap:10px;align-items:start}
  .ml-tag{margin-top:7px;padding:4px 0;border-radius:6px;text-align:center;font:700 9.5px/1 var(--mono);letter-spacing:.06em;background:var(--surface-2);color:var(--muted)}
  .ml-km .ml-tag{background:var(--accent-soft);color:var(--accent-text)}
  .ml-en .ml-tag{margin-top:3px}
  .ml-text{margin:0;overflow-wrap:break-word;word-break:normal;line-break:auto}
  .ml-km .ml-text{font-size:15.5px;line-height:1.95;letter-spacing:0;color:var(--text)}
  .ml-en .ml-text{font-size:13.5px;line-height:1.6;letter-spacing:0;color:var(--text-2)}
  .ml-text.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .ml-more{border:0;background:none;padding:2px 0;font:700 11.5px var(--font);color:var(--accent-text);cursor:pointer}
  .ml-more:hover{text-decoration:underline}
  .kmore{margin-top:2px}
  .kpron{align-items:center}.kpron .kform-text{flex:1;font-size:16px;line-height:1.8}.kpron-btn{margin-left:auto}
  .kex-pair{display:flex;flex-direction:column;gap:6px}.kex-pair .ml-en .ml-text{font-size:13px}
  .kex{margin-top:4px;padding-left:10px;border-left:3px solid rgba(var(--accent-rgb),.35);color:var(--text-2);font-size:13px;line-height:1.55}
  .kmeans[data-lang="km"] .ml-en,.kmeans[data-lang="en"] .ml-km{display:none}
  .kmeans[data-lang="km"] .ml-km .ml-tag,.kmeans[data-lang="en"] .ml-en .ml-tag{display:none}
  .kmeans[data-lang="km"] .ml,.kmeans[data-lang="en"] .ml{grid-template-columns:1fr}`;

  /* Inline SVG icons. The on-page card must not depend on the icon font: some sites (CSP font-src)
     refuse fonts that come from the extension, and the icons then show as empty boxes. */
  const F = { fill: 'currentColor' };
  const S = (w) => ({ fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'round' });
  const SVG = {
    'volume-high': [['path', { d: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z', ...F }], ['path', { d: 'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11', ...S(2) }]],
    'xmark': [['path', { d: 'M6 6l12 12M18 6L6 18', ...S(2.4) }]],
    'circle-exclamation': [['circle', { cx: 12, cy: 12, r: 9.5, ...S(2) }], ['path', { d: 'M12 7v6', ...S(2.4) }], ['circle', { cx: 12, cy: 16.5, r: 1.4, ...F }]]
  };
  function icon(name, extra) {
    if (!SVG[name]) { const i = el('i', 'fa-solid fa-' + name + (extra ? ' ' + extra : '')); i.setAttribute('aria-hidden', 'true'); return i; }
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const s = mk('svg', { viewBox: '0 0 24 24', width: '1em', height: '1em', 'aria-hidden': 'true', focusable: 'false' });
    s.style.cssText = 'display:inline-block;vertical-align:-.125em;flex:none' + (extra && /fa-fw/.test(extra) ? ';margin:0 .125em' : '');
    SVG[name].forEach(([tag, attrs]) => s.append(mk(tag, attrs)));
    return s;
  }

  window.KHR = { build, css, icon };
})();
